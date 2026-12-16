import React, { Suspense } from "react";
import { AddaHome } from "@/features/adda/AddaHome";

export default function AddaPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-white flex items-center justify-center p-8 text-[#191919] font-semibold">
          Loading Shongi Veranda...
        </div>
      }
    >
      <AddaHome />
    </Suspense>
  );
}
