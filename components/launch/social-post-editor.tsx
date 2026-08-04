"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  approveSocialPostAction,
  saveSocialPostAction,
  setSocialPostStatusAction,
} from "@/lib/actions/launch";
import { Field, selectClass } from "./field";

export interface SocialPostView {
  id: string;
  postKey: string;
  platform: string;
  contentType: string;
  caption: string;
  headline: string | null;
  callToAction: string | null;
  hashtags: string[];
  visualDirection: string | null;
  scheduledFor: string | null;
  status: string;
  versionNumber: number;
  createdBy: string;
}

/**
 * One platform-specific post. Saving creates a new version; approving is
 * explicit. Platform adaptations produce genuinely different posts, not
 * the same text with the platform renamed.
 */
export function SocialPostEditor({
  projectId,
  campaignId,
  post,
  platforms,
}: {
  projectId: string;
  campaignId: string;
  post: SocialPostView;
  platforms: string[];
}) {
  const router = useRouter();
  const [caption, setCaption] = React.useState(post.caption);
  const [headline, setHeadline] = React.useState(post.headline ?? "");
  const [cta, setCta] = React.useState(post.callToAction ?? "");
  const [hashtags, setHashtags] = React.useState(post.hashtags.join(", "));
  const [visual, setVisual] = React.useState(post.visualDirection ?? "");
  const [scheduledFor, setScheduledFor] = React.useState(post.scheduledFor ?? "");
  const [adaptTo, setAdaptTo] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    const result = await fn();
    setBusy(null);
    if (!result.ok) {
      setError(result.error ?? "That did not work.");
      return;
    }
    router.refresh();
  };

  const save = () =>
    run("save", () =>
      saveSocialPostAction({
        campaignId,
        postKey: post.postKey,
        platform: post.platform,
        contentType: post.contentType,
        caption,
        headline: headline || null,
        callToAction: cta || null,
        hashtags: hashtags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 15),
        visualDirection: visual || null,
        scheduledFor: scheduledFor || null,
      }),
    );

  const generate = async (tool: "social-post" | "platform-adaptation") => {
    setBusy(tool);
    setError(null);
    setNotice(null);
    try {
      const payload: Record<string, unknown> =
        tool === "social-post"
          ? {
              tool,
              campaignId,
              platform: post.platform,
              contentType: post.contentType,
              messageKey: post.postKey,
            }
          : { tool, postId: post.id, platform: adaptTo };
      const response = await fetch(`/api/projects/${projectId}/ai/launch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!result.ok) {
        setError(result.error ?? "That did not work.");
        return;
      }
      setNotice(
        tool === "platform-adaptation"
          ? `A genuinely different ${adaptTo} draft was created for you to review.`
          : "AI draft saved as a new draft version. Review it before approving.",
      );
      router.refresh();
    } catch {
      setError("That did not work. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const canApprove = post.status === "draft" || post.status === "reviewed";
  const otherPlatforms = platforms.filter((platform) => platform !== post.platform);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge>{post.platform}</Badge>
        <Badge variant="outline">{post.contentType.replace(/_/g, " ")}</Badge>
        <Badge variant="outline">v{post.versionNumber}</Badge>
        <Badge variant={post.status === "approved" ? "default" : "secondary"}>
          {post.status.replace(/_/g, " ")}
        </Badge>
        {post.createdBy === "ai" && post.status === "draft" ? (
          <Badge variant="destructive">AI draft — review required</Badge>
        ) : null}
      </div>

      <Field label={`Caption for ${post.platform}`}>
        <Textarea
          rows={5}
          maxLength={5000}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Headline (optional)">
          <Input
            value={headline}
            maxLength={200}
            onChange={(e) => setHeadline(e.target.value)}
          />
        </Field>
        <Field label="Call to action">
          <Input value={cta} maxLength={200} onChange={(e) => setCta(e.target.value)} />
        </Field>
        <Field label="Hashtags (comma-separated, suggestions only)">
          <Input value={hashtags} onChange={(e) => setHashtags(e.target.value)} />
        </Field>
        <Field label="Visual direction">
          <Input value={visual} maxLength={600} onChange={(e) => setVisual(e.target.value)} />
        </Field>
        <Field label="Planned post date (you post it yourself)">
          <Input
            type="date"
            value={scheduledFor}
            onChange={(e) => setScheduledFor(e.target.value)}
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy !== null} onClick={save}>
          {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save as new version
        </Button>
        {canApprove ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() => run("approve", () => approveSocialPostAction({ postId: post.id }))}
          >
            {busy === "approve" ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Check className="mr-2 h-4 w-4" />
            )}
            Approve
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(caption);
              setNotice("Caption copied.");
            } catch {
              setError("Your browser would not let us copy. Select the text manually.");
            }
          }}
        >
          <Copy className="mr-2 h-4 w-4" />
          Copy caption
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Handled externally:</span>
          <select
            aria-label={`External status for ${post.platform} post ${post.postKey}`}
            className={`${selectClass} h-8 w-auto`}
            value={
              ["scheduled_externally", "sent_externally"].includes(post.status)
                ? post.status === "sent_externally"
                  ? "posted_externally"
                  : post.status
                : ""
            }
            disabled={busy !== null}
            onChange={(e) => {
              if (!e.target.value) return;
              void run("status", () =>
                setSocialPostStatusAction({ postId: post.id, status: e.target.value }),
              );
            }}
          >
            <option value="">—</option>
            <option value="scheduled_externally">Scheduled in my own tool</option>
            <option value="posted_externally">Posted by me</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() => generate("social-post")}
        >
          {busy === "social-post" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          Generate for {post.platform}
        </Button>
        {otherPlatforms.length > 0 ? (
          <span className="flex items-center gap-1">
            <select
              aria-label={`Adapt ${post.postKey} to another platform`}
              className={`${selectClass} h-8 w-auto`}
              value={adaptTo}
              onChange={(e) => setAdaptTo(e.target.value)}
            >
              <option value="">Adapt to…</option>
              {otherPlatforms.map((platform) => (
                <option key={platform} value={platform}>
                  {platform}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null || adaptTo === ""}
              onClick={() => generate("platform-adaptation")}
            >
              {busy === "platform-adaptation" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="mr-2 h-4 w-4" />
              )}
              Adapt
            </Button>
          </span>
        ) : null}
      </div>

      {notice ? (
        <p aria-live="polite" className="text-sm font-medium">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Generate draft posts for the whole campaign, one per selected platform. */
export function GenerateCampaignDraftsButton({
  projectId,
  campaignId,
}: {
  projectId: string;
  campaignId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  return (
    <div className="space-y-2">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          setNotice(null);
          try {
            const response = await fetch(`/api/projects/${projectId}/ai/launch`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ tool: "social-campaign", campaignId }),
            });
            const result = await response.json();
            if (!result.ok) {
              setError(result.error ?? "That did not work.");
              return;
            }
            setNotice("Campaign drafts created — every one is a draft you review and approve.");
            router.refresh();
          } catch {
            setError("That did not work. Check your connection and try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="mr-2 h-4 w-4" />
        )}
        Generate campaign drafts
      </Button>
      {notice ? (
        <p aria-live="polite" className="text-sm font-medium">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Add a post manually — a key, a platform, and a caption to start from. */
export function AddSocialPostForm({
  campaignId,
  platforms,
}: {
  campaignId: string;
  platforms: string[];
}) {
  const router = useRouter();
  const [postKey, setPostKey] = React.useState("");
  const [platform, setPlatform] = React.useState(platforms[0] ?? "");
  const [caption, setCaption] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const add = async () => {
    setBusy(true);
    setError(null);
    const result = await saveSocialPostAction({
      campaignId,
      postKey: postKey.trim().toLowerCase().replace(/\s+/g, "-"),
      platform,
      contentType: "custom",
      caption,
      hashtags: [],
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPostKey("");
    setCaption("");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Post name (e.g. launch-day)">
          <Input value={postKey} maxLength={60} onChange={(e) => setPostKey(e.target.value)} />
        </Field>
        <Field label="Platform">
          <select
            className={selectClass}
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
          >
            {platforms.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Caption">
        <Textarea
          rows={3}
          maxLength={5000}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
      </Field>
      <Button
        size="sm"
        onClick={add}
        disabled={busy || postKey.trim() === "" || platform === ""}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Add post
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
