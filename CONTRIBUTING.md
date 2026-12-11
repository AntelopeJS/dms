# Contributing to AntelopeJS

Thank you for helping improve AntelopeJS.

## Before you start

- Search existing issues and discussions before opening a new one.
- Use an issue to discuss substantial features or behavior changes first.
- Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
- Follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Development

Each repository documents its prerequisites and commands in its README. Most
AntelopeJS JavaScript projects use Node.js and pnpm.

1. Fork or clone the repository.
2. Create a focused branch from the default branch.
3. Install dependencies with the lockfile intact.
4. Make the smallest change that solves the problem.
5. Run the repository's formatting, linting, type-checking, and test commands.
6. Add or update documentation and tests when behavior changes.

Do not commit generated artifacts, credentials, or unrelated formatting
changes unless the repository explicitly requires them.

## Commits and pull requests

Use [Conventional Commits](https://www.conventionalcommits.org/) for commit and
pull request titles, for example `fix(api): handle an empty response`.

Pull requests should:

- explain the problem and the chosen solution;
- link the relevant issue or discussion;
- call out breaking changes and migration steps;
- include evidence that the change was tested;
- remain small enough to review safely.

Maintainers may ask for changes before merging. AntelopeJS repositories
normally squash pull requests, so the pull request title becomes the commit on
the default branch.

## Continuous integration

Windows runs only in the nightly (`ci.yml`, 02:17 UTC). Pull requests and the
merge queue run Linux jobs only. A Windows job on every pull request is slow and
costs more, and two of the four known flaky tests fail only on Windows. A break
that only Windows shows therefore reaches the default branch before CI reports
it. The Gardener reads every nightly at 05:45 and files a task for a failure, so
the break is seen the next morning. Antony decided this on 2026-12-11 (ANT-4178).

## Releases

Maintainers publish from GitHub Actions. Work reaches the npm `next` dist-tag
when it merges into the default branch, and the `latest` dist-tag when the
release train releases it.
See the organization-wide
[release channels](https://github.com/AntelopeJS/.github/blob/main/CONTRIBUTING.md#release-channels)
guide for the full workflow.
