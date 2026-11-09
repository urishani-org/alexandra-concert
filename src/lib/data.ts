import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Piece = Database["public"]["Tables"]["pieces"]["Row"];
export type ProgramItem = Database["public"]["Tables"]["program_items"]["Row"];
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Settings = Database["public"]["Tables"]["concert_settings"]["Row"];
export type AppRole = Database["public"]["Enums"]["app_role"];
export type RoleRow = Database["public"]["Tables"]["user_roles"]["Row"];

async function must<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>) {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

export const useMe = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data } = await supabase.auth.getUser();
      return data.user;
    },
  });

export const useRoles = () =>
  useQuery({
    queryKey: ["roles"],
    queryFn: () => must<RoleRow[]>(supabase.from("user_roles").select("*")),
  });

export const useProfiles = () =>
  useQuery({
    queryKey: ["profiles"],
    queryFn: () =>
      must<Profile[]>(supabase.from("profiles").select("*").order("display_name")),
  });

export const usePieces = () =>
  useQuery({
    queryKey: ["pieces"],
    queryFn: () =>
      must<Piece[]>(
        supabase.from("pieces").select("*").order("position").order("created_at"),
      ),
  });

export const useProgram = () =>
  useQuery({
    queryKey: ["program"],
    queryFn: () =>
      must<ProgramItem[]>(supabase.from("program_items").select("*").order("position")),
  });

export const useSettings = () =>
  useQuery({
    queryKey: ["settings"],
    queryFn: () =>
      must<Settings>(supabase.from("concert_settings").select("*").eq("id", 1).single()),
  });

export function useInvalidate() {
  const qc = useQueryClient();
  return (...keys: string[]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}

export { must };
