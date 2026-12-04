import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { Member } from "../types/inventory";
import { toAppError } from "./errors";
import { call } from "./rpc";

export async function signIn(email: string, password: string): Promise<Session> {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw toAppError(error);
  return data.session;
}

// Confirmation is on, so this sends an email and returns without a session
export async function signUp(input: { name: string; email: string; password: string }): Promise<{ needsConfirmation: boolean }> {
  const { data, error } = await supabase.auth.signUp({
    email: input.email.trim(),
    password: input.password,
    // The database trigger reads full_name for the profile
    options: { data: { full_name: input.name.trim() }, emailRedirectTo: `${window.location.origin}/` },
  });
  if (error) throw toAppError(error);
  // Supabase hides existing emails by returning a user with no identities
  if (data.user && data.user.identities?.length === 0) throw toAppError({ code: "user_already_exists" });
  return { needsConfirmation: !data.session };
}

// The link in the email opens /reset-password signed in for one password change
export async function sendPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) throw toAppError(error);
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw toAppError(error);
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw toAppError(error);
}

export async function getSession(): Promise<Session | null> {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

// Calls back on sign in, sign out, token refresh and password recovery, returns the unsubscribe
export function onAuthChange(cb: (event: string, session: Session | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => cb(event, session));
  return () => data.subscription.unsubscribe();
}

// The signed-in member with their role, works for switched-off accounts too
export const getCurrentMember = () => call<Member>("get_me", {});

export const updateMyName = (fullName: string) => call<Member>("update_my_profile", { p_full_name: fullName });
