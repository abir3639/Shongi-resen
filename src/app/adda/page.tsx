import React, { Suspense } from "react";
import { AddaHome } from "@/features/adda/AddaHome";

export default function AddaPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#FFF8ED] flex items-center justify-center p-8 text-[#243B30] font-semibold">
          Loading Shongi Veranda...
        </div>
      }
    >
      <AddaHome />
    </Suspense>
  );
}
