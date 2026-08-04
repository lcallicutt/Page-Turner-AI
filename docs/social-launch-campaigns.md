# Social Launch Campaigns

Campaigns (`social_campaigns`) select platforms as labels (instagram,
facebook, linkedin, pinterest, x, threads, tiktok, youtube, custom) —
never accounts. Posts (`social_posts`) are versioned per
(post_key, platform) with the same supersede/approve lifecycle as
email, and are **genuinely platform-specific**: LinkedIn carries
professional insight, Instagram a concise caption plus visual
direction, Pinterest a searchable title/description, X a short version,
TikTok a hook and video-caption direction — never one text with the
platform renamed (tested: adaptations must differ in substance).

Captions are plain text (markup stripped through the shared sanitizer
path). Hashtags are labeled suggestions. Platform limits are treated as
changing guidance, not hardcoded truth (see the launch pack page's
"reviewed" date). Nothing is ever posted by the product;
`posted_externally` records the author's own action.
