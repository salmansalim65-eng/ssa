import { redirect } from "next/navigation";

/** A class opens in the notebook view, selected. */
export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/class-notes?class=${encodeURIComponent(id)}`);
}
