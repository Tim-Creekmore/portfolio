# TimsHouse (timothycreekmore.com)

## Design
All UI follows `DESIGN.md`. Read it before any UI work. If something isn't covered
there, ask instead of falling back to a default, then add the answer to DESIGN.md.

## Privacy
This repo is public. Never commit the research in `tim-creekmore.github.io/.research/`, `STATUS.md`, or any
data naming the private projects listed in `.privacy-terms.local` (git-ignored, on Tim's machine only), money,
family, private people's names (league-mates, team owners, chat usernames; NFL players on /receipts are
allowed, see DESIGN.md), hostnames or IPs. `npm run build` runs `scripts/check-privacy.mjs` over the output.
