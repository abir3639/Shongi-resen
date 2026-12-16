"use client";

export interface BluetoothHrReading {
  bpm: number;
  deviceName: string;
  measuredAtUtc: string;
}

export function isWebBluetoothSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  return Boolean(
    window.isSecureContext &&
      "bluetooth" in navigator &&
      typeof (navigator as unknown as { bluetooth?: { requestDevice?: unknown } })
        .bluetooth?.requestDevice === "function"
  );
}

/**
 * Parses standard Bluetooth SIG Heart Rate Measurement (0x2A37) payload.
 * Bit 0 of flags byte: 0 = UINT8 BPM at byte 1, 1 = UINT16 BPM (little-endian) at bytes 1..2.
 */
export function parseHeartRateMeasurement(view: DataView): number | null {
  if (view.byteLength < 2) return null;
  const flags = view.getUint8(0);
  const isUint16 = (flags & 0x01) !== 0;
  if (isUint16) {
    if (view.byteLength < 3) return null;
    return view.getUint16(1, true);
  }
  return view.getUint8(1);
}

export async function connectBluetoothHeartRateMonitor(
  onReading: (reading: BluetoothHrReading) => void,
  onDisconnect?: () => void
): Promise<{ deviceName: string; disconnect: () => void }> {
  if (!isWebBluetoothSupported()) {
    throw new Error(
      "Web Bluetooth requires a supported browser (Chrome/Edge/Android) over HTTPS or localhost."
    );
  }

  const bt = (
    navigator as unknown as {
      bluetooth: {
        requestDevice: (opts: {
          filters: { services: number[] }[];
        }) => Promise<{
          name?: string;
          gatt?: {
            connect: () => Promise<{
              getPrimaryService: (uuid: number) => Promise<{
                getCharacteristic: (uuid: number) => Promise<{
                  startNotifications: () => Promise<unknown>;
                  addEventListener: (
                    type: string,
                    listener: (e: Event) => void
                  ) => void;
                  value?: DataView;
                }>;
              }>;
            }>;
            disconnect: () => void;
            connected: boolean;
          };
          addEventListener: (type: string, listener: () => void) => void;
        }>;
      };
    }
  ).bluetooth;

  const device = await bt.requestDevice({
    filters: [{ services: [0x180d] }],
  });

  if (!device.gatt) {
    throw new Error("Selected Bluetooth device does not support GATT.");
  }

  const deviceName = device.name || "Bluetooth HR Sensor";
  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(0x180d);
  const char = await service.getCharacteristic(0x2a37);

  const handleChange = (event: Event) => {
    const target = event.target as unknown as { value?: DataView };
    if (!target?.value) return;
    const bpm = parseHeartRateMeasurement(target.value);
    if (bpm !== null && bpm >= 25 && bpm <= 250) {
      onReading({
        bpm,
        deviceName,
        measuredAtUtc: new Date().toISOString(),
      });
    }
  };

  char.addEventListener("characteristicvaluechanged", handleChange);
  device.addEventListener("gattserverdisconnected", () => {
    onDisconnect?.();
  });

  await char.startNotifications();

  return {
    deviceName,
    disconnect: () => {
      try {
        if (device.gatt?.connected) device.gatt.disconnect();
      } catch {
        // ignore
      }
    },
  };
}
