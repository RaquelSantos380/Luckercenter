import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !serviceKey) {
    return new Response(JSON.stringify({ error: "Server configuration missing" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const supabase = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: publication, error: publicationError } = await supabase
      .from("publications")
      .select("id,version,published_at")
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (publicationError) throw publicationError;

    if (!publication) {
      return new Response(JSON.stringify({
        version: null,
        published_at: null,
        pets: [],
      }), {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Cache-Control": "no-store, max-age=0",
        },
      });
    }

    const { data: items, error: itemsError } = await supabase
      .from("publication_items")
      .select("snapshot")
      .eq("publication_id", publication.id);

    if (itemsError) throw itemsError;

    // Keep the published names, photos and prices, but never trust the
    // published stock value: reservations change the live pets table.
    // Do not use snapshot.available here: it is historical and can be false
    // after a temporary stock reservation. The live pets table below is the
    // source of truth for current quantity and archived status.
    const snapshots = (items ?? [])
      .map((item) => item.snapshot)
      .filter((pet) => pet && pet.id);

    const petIds = [...new Set(snapshots.map((pet) => pet.id))];
    const livePets = [];

    // Query in small batches to avoid oversized PostgREST requests when the
    // published catalog contains many pets.
    const batchSize = 100;

    for (let i = 0; i < petIds.length; i += batchSize) {
      const batch = petIds.slice(i, i + batchSize);
      const { data, error: stockError } = await supabase
        .from("pets")
        .select("id,quantity,archived")
        .in("id", batch);

      if (stockError) throw stockError;
      if (data?.length) livePets.push(...data);
    }

    const liveStock = new Map(livePets.map((pet) => [pet.id, pet]));

    const pets = snapshots
      .map((snapshot) => {
        const current = liveStock.get(snapshot.id);
        if (!current) return null;

        return {
          ...snapshot,
          quantity: current.quantity,
          available: current.archived === false && Number(current.quantity) > 0,
        };
      })
      .filter((pet) => pet && pet.available === true);

    return new Response(JSON.stringify({
      version: publication.version,
      published_at: publication.published_at,
      pets,
    }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("smart-worker error", error);

    return new Response(JSON.stringify({
      error: "Unable to load catalog",
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
