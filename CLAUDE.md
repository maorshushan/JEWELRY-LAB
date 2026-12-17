# JEWELRY LAB: notes for contributors and agents

JEWELRY LAB is made by Maor Shushan. Its home is https://jewelrylab.maorshushan.com.

This repository is **public**.

- Keep `README.md` up to date in the same commit as any user-visible change: features, filters, export formats, setup steps, project structure, and roadmap. Move roadmap items into Features once they ship.
- Keep `LICENSE` (MIT) and the README's *License / Third-party* section accurate. When you add a dependency or a third-party asset, check its license is MIT-compatible, list it under Third-party if it needs attribution, and include its license file next to bundled assets (as in `public/hdr/LICENSE-mobicat.txt`).
- Never commit secrets, personal data, email addresses, or local machine paths.
- The app UI is English only. The product name is written "JEWELRY LAB", credited "by Maor Shushan".
- Before committing, run `npx tsc -b` and `npm run build`. (`tsc -p .` checks nothing here, because the root tsconfig only has project references.)
