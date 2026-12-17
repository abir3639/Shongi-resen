const mockSecureStoreMap = new Map();
const mockSqliteStoreMap = new Map();

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key) => mockSecureStoreMap.get(key) ?? null),
  setItemAsync: jest.fn(async (key, val) => {
    mockSecureStoreMap.set(key, String(val));
  }),
  deleteItemAsync: jest.fn(async (key) => {
    mockSecureStoreMap.delete(key);
  }),
  __resetMock: () => mockSecureStoreMap.clear(),
}));

jest.mock("expo-crypto", () => {
  let counter = 0;
  return {
    randomUUID: jest.fn(() => {
      counter += 1;
      return `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`;
    }),
    getRandomBytesAsync: jest.fn(async (length) => {
      const arr = new Uint8Array(length);
      for (let i = 0; i < length; i++) arr[i] = (i * 31 + 7) % 256;
      return arr;
    }),
    digestStringAsync: jest.fn(async (_algo, str) => {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return Math.abs(h).toString(16).padStart(64, "a");
    }),
    CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  };
});

jest.mock("expo-sqlite", () => ({
  openDatabaseAsync: jest.fn(async () => ({
    execAsync: jest.fn(async () => undefined),
    runAsync: jest.fn(async (sql, params = []) => {
      const normalized = String(sql).trim().toUpperCase();
      if (normalized.startsWith("INSERT OR REPLACE INTO ENCRYPTED_CACHE")) {
        const [accountId, cacheKey, payload, updatedAt] = params;
        mockSqliteStoreMap.set(`cache::${accountId}::${cacheKey}`, {
          account_id: accountId,
          cache_key: cacheKey,
          payload,
          updated_at: updatedAt,
        });
      } else if (normalized.startsWith("DELETE FROM ENCRYPTED_CACHE WHERE ACCOUNT_ID")) {
        const [accountId] = params;
        for (const k of Array.from(mockSqliteStoreMap.keys())) {
          if (k.startsWith(`cache::${accountId}::`)) mockSqliteStoreMap.delete(k);
        }
      } else if (normalized.startsWith("DELETE FROM ENCRYPTED_CACHE")) {
        for (const k of Array.from(mockSqliteStoreMap.keys())) {
          if (k.startsWith("cache::")) mockSqliteStoreMap.delete(k);
        }
      } else if (normalized.startsWith("INSERT OR REPLACE INTO OFFLINE_QUEUE")) {
        const [id, accountId, kind, payload, createdAt, attempts, lastError] = params;
        mockSqliteStoreMap.set(`queue::${accountId}::${id}`, {
          id,
          account_id: accountId,
          kind,
          payload,
          created_at: createdAt,
          attempts,
          last_error: lastError ?? "",
        });
      } else if (normalized.startsWith("UPDATE OFFLINE_QUEUE")) {
        const [attempts, lastError, id] = params;
        for (const [k, v] of mockSqliteStoreMap.entries()) {
          if (k.startsWith("queue::") && v.id === id) {
            v.attempts = attempts;
            v.last_error = lastError ?? "";
          }
        }
      } else if (normalized.startsWith("DELETE FROM OFFLINE_QUEUE WHERE ID")) {
        const [id] = params;
        for (const [k, v] of mockSqliteStoreMap.entries()) {
          if (k.startsWith("queue::") && v.id === id) mockSqliteStoreMap.delete(k);
        }
      } else if (normalized.startsWith("DELETE FROM OFFLINE_QUEUE WHERE ACCOUNT_ID")) {
        const [accountId] = params;
        for (const k of Array.from(mockSqliteStoreMap.keys())) {
          if (k.startsWith(`queue::${accountId}::`)) mockSqliteStoreMap.delete(k);
        }
      } else if (normalized.startsWith("DELETE FROM OFFLINE_QUEUE")) {
        for (const k of Array.from(mockSqliteStoreMap.keys())) {
          if (k.startsWith("queue::")) mockSqliteStoreMap.delete(k);
        }
      }
      return { changes: 1, lastInsertRowId: 1 };
    }),
    getFirstAsync: jest.fn(async (sql, params = []) => {
      const normalized = String(sql).trim().toUpperCase();
      if (normalized.includes("FROM ENCRYPTED_CACHE")) {
        const [accountId, cacheKey] = params;
        return mockSqliteStoreMap.get(`cache::${accountId}::${cacheKey}`) ?? null;
      }
      return null;
    }),
    getAllAsync: jest.fn(async (sql, params = []) => {
      const normalized = String(sql).trim().toUpperCase();
      if (normalized.includes("FROM OFFLINE_QUEUE")) {
        const [accountId] = params;
        const rows = [];
        for (const [k, v] of mockSqliteStoreMap.entries()) {
          if (k.startsWith(`queue::${accountId}::`)) rows.push(v);
        }
        rows.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
        return rows;
      }
      return [];
    }),
  })),
  __resetMock: () => mockSqliteStoreMap.clear(),
}));

const mockFileSystem = {
  cacheDirectory: "file:///tmp/shongi-cache/",
  documentDirectory: "file:///tmp/shongi-docs/",
  EncodingType: { Base64: "base64", UTF8: "utf8" },
  makeDirectoryAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async () => undefined),
  writeAsStringAsync: jest.fn(async () => undefined),
  readAsStringAsync: jest.fn(async () => "base64mock"),
  downloadAsync: jest.fn(async (_url, dest) => ({ uri: dest, status: 200 })),
  getInfoAsync: jest.fn(async () => ({ exists: true, size: 1024 })),
};

jest.mock("expo-file-system", () => mockFileSystem);
jest.mock("expo-file-system/legacy", () => mockFileSystem);

jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: "Light", Medium: "Medium", Heavy: "Heavy" },
  NotificationFeedbackType: { Success: "Success", Warning: "Warning", Error: "Error" },
}));

jest.mock("expo-speech", () => ({
  speak: jest.fn(),
  stop: jest.fn(),
}));

jest.mock("expo-clipboard", () => ({
  setStringAsync: jest.fn(async () => undefined),
  getStringAsync: jest.fn(async () => ""),
}));

jest.mock("expo-location", () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 23.7925, longitude: 90.4078, accuracy: 18 },
  })),
  Accuracy: { Balanced: 3 },
}));

jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  requestPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: "ExponentPushToken[jest-mock]" })),
  scheduleNotificationAsync: jest.fn(async () => "notif-id-1"),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  AndroidImportance: { MAX: 5, HIGH: 4, DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DAILY: "daily", DATE: "date" },
}));

jest.mock("expo-device", () => ({
  isDevice: false,
  modelName: "Jest Virtual Device",
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: {
      extra: {
        shongiEnv: "development",
        apiBaseUrl: "http://127.0.0.1:3000",
        billingPreviewEnabled: false,
      },
    },
  },
}));

jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: {
    fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
    addEventListener: jest.fn(() => jest.fn()),
  },
}));

jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ status: "granted", canAskAgain: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: "granted", canAskAgain: true })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  getPendingResultAsync: jest.fn(async () => null),
  MediaTypeOptions: { Images: "Images" },
}));

jest.mock("expo-document-picker", () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

jest.mock("expo-av", () => ({
  Audio: {
    requestPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
    setAudioModeAsync: jest.fn(async () => undefined),
    Recording: {
      createAsync: jest.fn(async () => ({
        recording: {
          stopAndUnloadAsync: jest.fn(async () => undefined),
          getURI: jest.fn(() => "file:///tmp/voice.m4a"),
        },
      })),
    },
    RecordingOptionsPresets: { HIGH_QUALITY: {} },
    Sound: {
      createAsync: jest.fn(async () => ({
        sound: {
          playAsync: jest.fn(async () => undefined),
          stopAsync: jest.fn(async () => undefined),
          unloadAsync: jest.fn(async () => undefined),
          setOnPlaybackStatusUpdate: jest.fn(),
        },
      })),
    },
  },
}));

jest.mock("expo-font", () => ({
  useFonts: jest.fn(() => [true, null]),
  isLoaded: jest.fn(() => true),
}));

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => undefined),
  hideAsync: jest.fn(async () => undefined),
}));

jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const MockIcon = ({ name, ...props }) => React.createElement("Text", props, name);
  return {
    Ionicons: MockIcon,
    Feather: MockIcon,
    MaterialCommunityIcons: MockIcon,
  };
});
