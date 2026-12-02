# Aligner Roadmap

Working copy: https://claude.ai/artifact/6LHcoT9LBLLRMFCfHZbB1Q (as of 2026-11-30).
Update this file when the plan changes.

## The goal

Aligner becomes the one connected map of how an organization works, so anyone can see what is
decided, who owns it, and which doc is current.

Today the truth is split across rooms. Conversations happen in isolation, decisions go stale
without anyone noticing, PRDs circulate to some people and not others, and SOPs live in
someone's drive. We fix this in order: first each member maps what they see, then we connect
those maps, then we attach the decisions and documents to the steps they govern, then we keep
it all current.

```
1. Map the org  ->  2. Connect maps  ->  3. Source of truth  ->  4. Keep it alive
   (now)
```

Each phase builds on the one before: there is nothing to connect until members have mapped
their part.

## Where we are today

Members of an organization can each map their journeys and see everyone else's. Steps can
already be marked proposed or retired, which leaves room for change proposals later.

| Shipped | What it does |
| --- | --- |
| Organizations and members (Dec 1) | Create an organization, invite people by email as admin or member, see every map in it; each map is labeled with whose view it is |
| Google Docs linking (Nov 15) | Attach a Google Doc to any step; Aligner shows its title and last edit |
| Accounts and ranked journeys (Nov 14) | Email or Google sign-in; each person keeps a ranked list of their journeys |
| Reality map (Nov 14) | Canvas of start, step, decision, variation and end nodes across digital, physical and data layers, with roles and SOP links on variations |

## Phase 1: Map the organization (now)

Every member of an organization maps the work they see, in their own words, inside one shared
workspace.

- **Organizations and members.** *(shipped)* Create an organization, invite members by email,
  give each a role (admin, member). Maps move from one owner to the organization's workspace.
- **Guided walkthrough.** A member picks a journey and walks it step by step: what starts it,
  what they do, who they hand off to, where it goes wrong. Claude asks the follow-up questions
  and drafts the map as they talk.
- **My view, labeled as mine.** *(shipped)* Each map records whose perspective it is, so two
  people's versions of the same journey can sit side by side.
- **People and teams as real things.** Roles on a step point to actual members or teams, not
  free text.
- **Invite emails.** Invites are not emailed yet: the invited person sees them when they sign in
  with that address. Sending needs a mail provider (no service-role key in the app).

**Done when:** a 5-10 person team can each map their part of one journey in under 30 minutes,
and an admin can see every map in the organization.

## Phase 2: Connect the maps

Separate perspectives join into one organization map, and the places where people disagree
become visible.

- **Handoffs link maps.** When my journey ends with "hand to Finance," that step links to the
  start of Finance's journey. The organization map is built from these links.
- **Same step, different views.** Mark two steps from different members as the same thing.
  Aligner shows where their descriptions, owners or docs disagree.
- **Gap finding.** Claude reads the connected map and flags handoffs nobody receives, steps with
  no owner, and variations with no SOP.
- **Organization view.** Zoom out to see all journeys and how they connect; zoom in to any one
  person's view.

**Done when:** two teams map their sides of a shared process and Aligner shows the joined flow
plus at least the obvious gaps between them.

## Phase 3: Attach the source of truth

Every decision, PRD and SOP hangs off the steps it governs, so finding the current answer means
clicking the step.

- **Decisions as records.** A decision has what was decided, who decided, when, and which steps
  it changes. A newer decision replaces the old one instead of piling up beside it.
- **Typed documents.** Linked docs are tagged PRD, SOP or reference, with an owner and a review
  date. Builds on today's Google Docs linking.
- **Search by question.** "How do we handle refunds?" lands on the step, its SOP and the latest
  decision about it.
- **Coverage view.** Which steps have an SOP, which variations are marked "no SOP yet," which
  docs are past their review date.

**Done when:** a new hire can find the current SOP and the latest decision for any mapped step
without asking anyone.

## Phase 4: Keep it alive

The map stays true because changes reach the people they affect, and anything stale gets
flagged.

- **Change proposals.** Anyone can propose a change to a step (the "proposed" status already
  exists); the step's owner approves it, and the old version is kept in history.
- **Notify who is affected.** When a decision or SOP changes, everyone whose steps connect to it
  is told, in Slack or email.
- **Staleness flags.** Docs past review, steps nobody has confirmed in 90 days, and decisions
  that conflict are surfaced to their owners.
- **Capture from conversations.** Claude reads meeting notes or a thread and proposes the
  decisions and map changes it finds, for an owner to accept.

**Done when:** a decision made in one meeting shows up on the map and reaches every affected
team within a day, without anyone copying it by hand.

## Open questions

- [ ] Who is the first customer team, and which journey do they map first?
- [x] Can members see each other's maps by default, or only admins until maps are shared?
      Decided: every member sees every map in the organization; only the author edits it.
- [ ] Phase 1 walkthrough: typed chat first, or voice too?
- [ ] Do decisions live in Aligner, or do we link to where they already live (Slack, Notion,
      Google Docs)?
- [ ] Which tools beyond Google Docs matter first (Notion, Confluence, Slack)?
- [ ] Pricing unit: per organization or per member?
