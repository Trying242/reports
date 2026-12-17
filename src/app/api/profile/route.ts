import { redirect } from "next/navigation";
import { createProfile } from "@/server/actions";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const result = await createProfile(await request.formData());
  redirect(result?.error ? `/welcome?error=${result.error}` : "/");
}
