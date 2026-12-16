import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { replaceBazarItemsForGuardian } from "@/lib/server/guardian-extras";
import { jsonError, jsonOk } from "@/lib/server/http";

const BazarSchema = z.object({
  items: z.array(
    z.object({
      id: z.string().optional(),
      name: z.string().min(1).max(120),
      quantityLabel: z.string().min(1).max(60),
      category: z.string().max(40),
      guardWarning: z.record(z.string(), z.unknown()).nullable().optional(),
    })
  ),
});

export async function PUT(request: Request) {
  try {
    const user = await requireServerSession();
    const body = BazarSchema.parse(await request.json());
    const items = await replaceBazarItemsForGuardian(user, body.items);
    return jsonOk({ items });
  } catch (err) {
    return jsonError(err);
  }
}
