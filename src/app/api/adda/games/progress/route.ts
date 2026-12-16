import { z } from "zod";
import { recordCourtyardGameProgress } from "@/lib/server/adda-service";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const ProgressSchema = z.object({
  gameKey: z.enum([
    "aam_kurano",
    "hate_bajare",
    "purono_sur",
    "probader_ashor",
    "amader_gram",
    "ghuri_utshob",
    "rannaghor",
    "chobir_mela",
    "ludo",
    "fuler_bagan",
  ]),
  score: z.number().min(0).max(100000).optional(),
  difficulty: z.enum(["easy", "medium", "relaxed"]).optional(),
  activeSeconds: z.number().min(0).max(14400).optional(),
  completed: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = ProgressSchema.parse(await request.json());
    const progress = await recordCourtyardGameProgress(user, body);
    return jsonOk({ progress });
  } catch (err) {
    return jsonError(err);
  }
}
