import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  createDoctorAppointment,
  listDoctorAppointments,
  updateDoctorAppointment,
} from "@/lib/server/caregiver-health-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateApptSchema = z.object({
  guardianId: z.string().min(1),
  title: z.string().min(1).max(140),
  clinicianName: z.string().max(100).optional(),
  specialty: z.string().max(80).optional(),
  clinicName: z.string().max(120).optional(),
  clinicPhone: z.string().max(40).optional(),
  clinicAddress: z.string().max(200).optional(),
  scheduledAtUtc: z.string().min(1),
  timezone: z.string().max(80).optional(),
  notes: z.string().max(500).optional(),
  questions: z.array(z.string().max(200)).max(20).optional(),
  assignedToId: z.string().nullable().optional(),
});

const PatchApptSchema = z.object({
  appointmentId: z.string().min(1),
  title: z.string().min(1).max(140).optional(),
  clinicianName: z.string().max(100).optional(),
  scheduledAtUtc: z.string().optional(),
  notes: z.string().max(500).optional(),
  questions: z.array(z.string().max(200)).max(20).optional(),
  assignedToId: z.string().nullable().optional(),
  status: z.enum(["scheduled", "completed", "cancelled"]).optional(),
});

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const parentId = searchParams.get("parent");
    if (!parentId) return jsonOk({ appointments: [] });
    const appointments = await listDoctorAppointments(user, parentId);
    return jsonOk({ appointments });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateApptSchema.parse(await request.json());
    const appointment = await createDoctorAppointment(user, body);
    return jsonOk({ appointment }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchApptSchema.parse(await request.json());
    const { appointmentId, ...patch } = body;
    const appointment = await updateDoctorAppointment(user, appointmentId, patch);
    return jsonOk({ appointment });
  } catch (err) {
    return jsonError(err);
  }
}
