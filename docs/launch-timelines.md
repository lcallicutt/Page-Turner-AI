# Launch Timelines

## Templates live in code, versioned

`lib/launch/timeline-templates.ts` (`TIMELINE_TEMPLATE_VERSION`), like
the KDP checklist definitions and requirement seeds: template changes
go through code review with a version bump; seeded tasks record the
version on the profile; there is deliberately no admin UI or template
table. One template list serves the checklist (by section) and the
timeline/calendar (by date).

## Stages and per-type offsets

Each task has a stage; `STAGE_OFFSETS[launchType][stage]` yields a
relative day (negative = before launch) or `null` = the stage does not
exist for that type and its tasks are not seeded:

- **30-day**: foundation −28, preparation −18, promotion −11, countdown −5, launch 0, follow-up +3, ongoing +14
- **14-day**: −13 / −8 / −5 / −3 / 0 / +3 / +10
- **7-day**: −7 / −4 / −3 / −2 / 0 / +2 / +5
- **Same-day**: everything at 0 except follow-up +1, ongoing +7; no countdown
- **Evergreen**: offsets from the start date (0/+5/+10/+30); **no countdown and no launch day**
- **Custom**: seeds the essential checklist core (strategy, listing, assets, launch day 0, follow-up +2); the author owns all dates

## Time zones

Due dates land at ~09:00 local time in the profile's IANA time zone on
the correct calendar date (`dueDateFor`): the anchor's calendar date in
that zone, plus the stage offset, adjusted to local 09:00. DST
transitions may shift the wall time by an hour; the calendar date is
the contract. Invalid zones fall back to UTC. **Entirely deterministic
— AI never computes a date, and date math never consumes AI allowance.**

## Regeneration

Additive and idempotent (`initializeTimeline`): new template tasks
insert; incomplete template tasks refresh dates/copy; **completed and
skipped tasks are preserved exactly**; template tasks the new plan no
longer includes are marked `outdated_template = 1` (excluded from
applicability), never deleted, and un-marked if the plan changes back;
custom tasks are never touched. The unique
(launch_profile_id, template_key) constraint makes double-initialization
harmless. Every generation records a launch event with counts and the
template version.
