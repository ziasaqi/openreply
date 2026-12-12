"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import FlowBuilder, { type BuilderFlow } from "@/components/flow-builder/flow-builder";

export default function AutomationBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [flow, setFlow] = useState<BuilderFlow | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/flows/${id}`)
      .then((r) => r.json())
      .then((json) => {
        if (!json?.success || !json.data.graph) setError(json?.error ?? "This automation couldn't be opened.");
        else setFlow(json.data);
      })
      .catch(() => setError("This automation couldn't be opened."));
  }, [id]);

  if (error)
    return (
      <div className="py-20 text-center">
        <p className="font-medium">{error}</p>
        <Link href="/automations" className="mt-3 inline-block text-sm text-accent hover:underline">
          Back to Automations
        </Link>
      </div>
    );
  if (!flow) return <div className="py-20 text-center text-sm text-muted">Opening builder…</div>;
  return <FlowBuilder initial={flow} />;
}
