"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createEmailCampaignAction, createSocialCampaignAction } from "@/lib/actions/launch";
import { Field, selectClass } from "./field";

const EMAIL_CAMPAIGN_TYPES: [string, string][] = [
  ["seven_email_launch", "Seven-email launch sequence"],
  ["announcement", "Announcement"],
  ["review_request", "Review request"],
  ["evergreen", "Evergreen"],
  ["custom", "Custom"],
];

export function CreateEmailCampaignForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [campaignType, setCampaignType] = React.useState("seven_email_launch");
  const [seedSequence, setSeedSequence] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    const result = await createEmailCampaignAction({
      projectId,
      name,
      campaignType,
      seedSequence,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push(`/dashboard/projects/${projectId}/launch/emails/${result.data.campaignId}`);
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Campaign name">
          <Input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Campaign type">
          <select
            className={selectClass}
            value={campaignType}
            onChange={(e) => setCampaignType(e.target.value)}
          >
            {EMAIL_CAMPAIGN_TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {campaignType === "seven_email_launch" ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={seedSequence}
            onChange={(e) => setSeedSequence(e.target.checked)}
          />
          Start from the seven-email sequence
        </label>
      ) : null}
      <Button size="sm" onClick={create} disabled={busy || name.trim() === ""}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Create email campaign
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const SOCIAL_CAMPAIGN_TYPES: [string, string][] = [
  ["cover_reveal", "Cover reveal"],
  ["countdown", "Countdown"],
  ["launch_week", "Launch week"],
  ["launch_day", "Launch day"],
  ["post_launch", "Post-launch"],
  ["evergreen", "Evergreen"],
  ["custom", "Custom"],
];

const PLATFORMS: [string, string][] = [
  ["instagram", "Instagram"],
  ["facebook", "Facebook"],
  ["linkedin", "LinkedIn"],
  ["pinterest", "Pinterest"],
  ["x", "X"],
  ["threads", "Threads"],
  ["tiktok", "TikTok"],
  ["youtube", "YouTube"],
];

export function CreateSocialCampaignForm({
  projectId,
  presetType,
  presetName,
}: {
  projectId: string;
  presetType?: string;
  presetName?: string;
}) {
  const router = useRouter();
  const [name, setName] = React.useState(presetName ?? "");
  const [campaignType, setCampaignType] = React.useState(presetType ?? "launch_week");
  const [platforms, setPlatforms] = React.useState<string[]>([]);
  const [customPlatform, setCustomPlatform] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const toggle = (platform: string) => {
    setPlatforms((current) =>
      current.includes(platform)
        ? current.filter((entry) => entry !== platform)
        : [...current, platform],
    );
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    const selected = [
      ...platforms,
      ...(customPlatform.trim() ? [customPlatform.trim().toLowerCase()] : []),
    ];
    const result = await createSocialCampaignAction({
      projectId,
      name,
      campaignType,
      selectedPlatforms: selected,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push(`/dashboard/projects/${projectId}/launch/social/${result.data.campaignId}`);
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Campaign name">
          <Input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Campaign type">
          <select
            className={selectClass}
            value={campaignType}
            onChange={(e) => setCampaignType(e.target.value)}
          >
            {SOCIAL_CAMPAIGN_TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Platforms</legend>
        <div className="flex flex-wrap gap-3 text-sm">
          {PLATFORMS.map(([value, label]) => (
            <label key={value} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={platforms.includes(value)}
                onChange={() => toggle(value)}
              />
              {label}
            </label>
          ))}
        </div>
        <Field label="Another platform (optional)">
          <Input
            value={customPlatform}
            maxLength={40}
            placeholder="e.g. substack"
            onChange={(e) => setCustomPlatform(e.target.value)}
          />
        </Field>
      </fieldset>
      <Button
        size="sm"
        onClick={create}
        disabled={
          busy || name.trim() === "" || (platforms.length === 0 && customPlatform.trim() === "")
        }
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Create social campaign
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
