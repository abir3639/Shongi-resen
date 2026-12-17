import { connection } from "next/server";
import { NextResponse } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import {
  buildExpensesCsv,
  listFamilyExpenses,
} from "@/lib/server/caregiver-expenses-service";
import { jsonError } from "@/lib/server/http";

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const parentId = searchParams.get("parent");
    if (!parentId) {
      return new NextResponse("Date,Title,Category,Currency,Amount\n", {
        status: 200,
        headers: { "Content-Type": "text/csv; charset=utf-8" },
      });
    }
    const { expenses } = await listFamilyExpenses(user, parentId, {
      month: searchParams.get("month") ?? undefined,
      category: searchParams.get("category") ?? undefined,
    });
    const csv = buildExpensesCsv(expenses);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="shongi-family-expenses-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
