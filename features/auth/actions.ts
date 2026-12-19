"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import {
  bootstrapCompanySchema,
  loginSchema,
  requestPasswordResetSchema,
  type BootstrapCompanyInput,
  type LoginInput,
  type RequestPasswordResetInput,
} from "./schemas";

/** Where a sign-in may send the person back to: only the Class Notes connect
 * page (ChatGPT's OAuth request), else the dashboard. Never another site. */
function safeNext(next: unknown) {
  if (typeof next !== "string" || next.length > 4000) return "/dashboard";
  return next === "/class-notes/connect" || next.startsWith("/class-notes/connect?") ? next : "/dashboard";
}

export async function signIn(input: LoginInput, next?: string) {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createClient();

  // Supabase Auth itself is still email/password; this resolves the
  // username to its account's email first. A missing username and a wrong
  // password both surface the same generic message — deliberately not
  // distinguishing "no such username" from "wrong password".
  const { data: email } = await supabase
    .schema("core")
    .rpc("fn_username_to_email", { p_username: parsed.data.username });

  if (!email) return { error: "Invalid username or password" };

  const { error } = await supabase.auth.signInWithPassword({ email, password: parsed.data.password });
  if (error) return { error: "Invalid username or password" };

  redirect(safeNext(next));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(input: RequestPasswordResetInput) {
  const parsed = requestPasswordResetSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email);
  if (error) return { error: error.message };

  return { success: true };
}

export async function bootstrapCompany(input: BootstrapCompanyInput) {
  const parsed = bootstrapCompanySchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createClient();
  const { error } = await supabase.schema("core").rpc("fn_bootstrap_company", {
    p_company_name: parsed.data.companyName,
    p_company_code: parsed.data.companyCode,
    p_country: parsed.data.country,
  });

  if (error) return { error: error.message };

  revalidatePath("/dashboard");
  redirect("/dashboard");
}
