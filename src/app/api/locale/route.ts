import { setLocale } from "@/server/actions";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  await setLocale(await request.formData());
}
