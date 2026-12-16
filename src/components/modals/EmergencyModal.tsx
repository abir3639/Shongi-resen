"use client";

import React from "react";
import { SosModal } from "@/features/sos/SosModal";

export function EmergencyModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return <SosModal open={open} onClose={onClose} />;
}
