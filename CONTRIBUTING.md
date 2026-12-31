# Contributing

Thanks for helping with Mo Time. Bug reports and ideas are welcome.

## Reporting a bug

Open an issue and include:

- Browser and version (Chrome, Brave, or Edge).
- Mo Time version (shown on the extensions page).
- Mode (Posting, Business, or Off) and any Facebook or distraction options that were on.
- The address of the page, with anything personal removed.
- What you expected and what happened.

Please don't post screenshots that show private messages, account details, or other personal information.

## Suggesting a feature

Open a feature request and describe the problem you want solved, not only the feature.

## Making a change

1. Fork the repo and create a branch.
2. Load the `extension/` folder with **Load unpacked** on the extensions page.
3. Make your change. Keep Mo Time local only: no network requests, no analytics, no accounts.
4. Run the unit tests: `node --test tests/*.test.js`
5. Build a zip to check it: `python3 scripts/build-release.py`
6. Open a pull request that explains the change and how you tested it.

Social sites change their layouts often. If you fix a page rule, add a unit test for that address.

## Code of conduct

Be respectful. Keep discussion about the project.
