# Voice-of-Needy-front-end

Front-end codes for the Voice of Needy Foundation Livelihood IDS.

A frontend-only operations dashboard for the Livelihood Program. Every record and figure is fictional, including candidate IDs, names, phone numbers, companies, projects, salaries, and assessment results. Centre and district labels are geographic context. The synthetic snapshot date is **23 November 2026**.

## Run the demo

Requires Node.js 22+ and npm or pnpm.

```sh
npm install
npm run dev
```

Open **http://127.0.0.1:5173**. On this Mac, if Node is available only through the Codex workspace bundle, run the following from this directory.

```sh
export PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/bin/fallback:$PATH"
pnpm install
pnpm dev
```

Use `npm run build` for a production build, `npm run preview` to serve it, `npm run typecheck` for TypeScript, and `npm test` for calculation tests. The same scripts work with pnpm.

## Information architecture

| Workspace | What to demonstrate |
| --- | --- |
| Overview | Candidate journey conversion, demographic representation, trends and programme comparisons |
| Mobilisation & Registration | Individual candidate entry, monthly target-list import, separate mobilised/registered tables, controlled call responses, document verification and registration editing |
| Training | Separate enrollment, 44-day syllabus plan, weekly and daily attendance, paginated dropout review, and module/session completion |
| Assessment | Individual assessment entry plus batch baseline/endline scores for each training module |
| Employment Readiness | Readiness-stage analysis plus one trainer form for profile/document/resume/interview status, preferences and final sign-off |
| Placement & Follow-up | Separate placement and follow-up forms/tables, three latest appearances, and 1, 3, 6, 12 and 24-month employment follow-ups |
| Employers | Engagement, vacancy creation/update, remaining positions and mapped candidates |

Use the global filters to update scorecards, charts and tables. Charts do not cross-filter other visuals. Tables support record search, status, sort, pagination and CSV export. The role switcher previews three demo roles. Leadership can edit across the workspace. Mobilisers can edit mobilisation and registration. Trainers and placement coordinators can edit training, assessment, employment readiness, placement, follow-up and employer records. Data-entry actions open in centred modals, validate inputs and update the current in-memory session. Reload to reset the demo.

The desktop navigation can collapse to an icon rail, allowing the dashboard to use the full available width. Pages show the primary indicators and visualisations first; secondary comparisons remain available inside expandable **More insights** sections to reduce visual overload.

## Counting rules and working assumptions

- Date and financial-year filters select first-contact cohorts. The same reporting cutoff applies to stage events and due follow-ups. The unfiltered KPI change compares consecutive cumulative month-end snapshots. A selected month, date range or financial year compares with the preceding equivalent period.
- Candidate ID is the unique count key. Missing IDs use a provisional record key while flagged duplicates remain visible. Re-entry and previous batch associations live on the existing candidate record. Training batches use a recorded batch size; the dashboard does not present this as an approved intake figure.
- Registration and enrollment are separate events. Enrollment assigns a registered candidate to one centre and batch. Training completion uses enrolled candidates. Assessment coverage and improvement use paired module scores. The demo uses a 12-point improvement threshold and a 75% attendance alert threshold.
- The verified job-joining denominator is training completers due for support. Offers and selections are separate. Placement suitability uses joined candidates with all four mandatory criteria assessed.
- Retention is verified employment at the milestone, divided by all job starters due. Exited, unreachable, unverified, and missing outcomes remain in the denominator. The lifecycle funnel’s Retained stage is the subset with both verified joining and verified 12-month employment.
- Current openings use recorded vacancy expiry, open status and remaining positions. Recording a placed appearance reduces the selected vacancy by one position. The readiness gate requires completed training, checklist evidence and trainer sign-off, with a logged exception for travel or accessibility accommodations.
- Targets and definitions reference the supplied IDS questions and Theory of Change. Confirm attendance and improvement thresholds, comparable assessment instruments, eligibility windows, suitability evidence, vacancy validity, retention verification and target baselines with VNF.
- The training plan is seeded from the supplied 44-day syllabus sheet and grouped into Retail, General, Soft Skills, Computer, English and Interview Readiness modules. Final assessment questionnaires and the final 62-question candidate-profile instrument remain pending from VNF.

The app runs independently of Google Sheets. The provided references were reviewed for field definitions, workflow and measurement design. Code and UI contain synthetic records generated by the app.

## Brand alignment

The dashboard uses the blue and pink colours from the VNF identity. A cropped wheelchair icon is used in the navigation and as the browser favicon, without duplicating the foundation name embedded in the image.

## GitHub Pages

In the repository, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. Push to `main` or run **Deploy VNF IDS to GitHub Pages** from the Actions tab. The workflow runs TypeScript checks and tests before publishing the static build.
