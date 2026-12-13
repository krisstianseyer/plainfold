# Packaging

Plainfold builds all three required installers from one codebase. Tauri only builds installers for the operating system it runs on, so the release matrix builds each family on its own machine or container.

## Windows 11

Requirements: Node, Rust (MSVC toolchain), WebView2 (included in Windows 11), and the Tauri prerequisites.

```powershell
npm ci
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build
```

Results:

- `src-tauri/target/release/plainfold.exe`
- `src-tauri/target/release/bundle/nsis/Plainfold_<version>_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/Plainfold_<version>_x64_en-US.msi`

`bundle.targets` is `"all"`, so Tauri produces the formats supported on the host. Windows produces NSIS and MSI. Both were install-tested; NSIS remains the default per-user installer for the checklist below.

Local builds are unsigned. Release builds from CI are Authenticode-signed through SignPath; see [Windows code signing](#windows-code-signing). An unsigned build shows the SmartScreen "Windows protected your PC" panel with publisher "Unknown publisher", which is expected and not a packaging defect.

Install test checklist:

1. Run the NSIS installer as a normal user. The MSI is per-machine and may prompt for elevation.
2. Confirm the installer shows Plainfold and the page-with-cursor icon.
3. Launch from the Start menu. The window title is Plainfold.
4. Confirm the taskbar icon is the page-with-cursor icon.
5. Confirm the Start Menu entry. For MSI, confirm the Desktop shortcut. For NSIS, confirm the finish-page Desktop shortcut option is checked by default.
6. Open a vault, create a file, type text, save with Ctrl+S, close, and reopen. The text is still on disk.
7. Confirm network behavior. With the placeholder update source, launch makes no request. After configuring a real source, the only request is the optional GitHub Releases check; turn off automatic checks in Settings > Updates and confirm a launch makes no request. Confirm no other network activity and no telemetry.

## Windows portable edition

The portable edition is a plain folder containing `Plainfold.exe` and a short README, with no archive or installer. It keeps its state next to the executable:

- Settings, search index, logs, and WebView2 data live in `Plainfold-data/` beside `Plainfold.exe`.
- The folder is assembled fresh and ships no settings, logs, search index, or other user data.
- It uses its own identifier (`com.plainfold.app.portable`), so it can run alongside an installed copy and does not read the installed copy's data.
- Windows 11 includes WebView2; Windows 10 needs the WebView2 Evergreen Runtime.

Build:

```powershell
npm ci
npm run portable
```

Result: `src-tauri/target/release/bundle/portable/Plainfold_<version>_portable_x64/`

Release archives the folder as `Plainfold_<version>_portable_x64.7z` (7-Zip, ultra) beside a `.sha256` file. `npm run portable` alone only assembles the folder; the CI Windows job creates the archive.

The portable build uses a separate Cargo target directory (`src-tauri/target/portable`), so it does not overwrite the installed release binary or the installers.

Portable test checklist:

1. Copy the folder to a writable local folder or USB stick.
2. Launch `Plainfold.exe`. Confirm `Plainfold-data` appears next to it and that no settings from an installed copy appear.
3. Open a vault, create a file, type, save with Ctrl+S, close, and reopen. Confirm the text persists.
4. Confirm `Plainfold-data` holds the settings, search index, logs, and WebView2 data.
5. Delete `Plainfold-data`, relaunch, and confirm the edition starts blank.
6. Move or rename the extracted folder and confirm it still runs with its state beside the exe.

## Debian family (Debian, Ubuntu, Mint, Pop! OS)

System packages (Ubuntu 22.04/24.04 names):

```sh
sudo apt update
sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Build:

```sh
npm ci
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build -- --bundles deb,appimage
```

Results:

- `src-tauri/target/release/bundle/deb/plainfold_<version>_amd64.deb`
- `src-tauri/target/release/bundle/appimage/Plainfold_<version>_amd64.AppImage`

Install test:

```sh
sudo dpkg -i src-tauri/target/release/bundle/deb/plainfold_<version>_amd64.deb
plainfold
```

On first launch, accept the Desktop shortcut prompt and confirm `Plainfold.desktop` appears on the Desktop. Decline on a later clean-profile run and confirm the app does not ask again. Confirm the application-menu entry exists. Then repeat the open/create/edit/save checklist. Remove with `sudo apt remove plainfold`.

## Fedora and Red Hat family (Fedora, RHEL, Rocky, AlmaLinux)

System packages (Fedora names):

```sh
sudo dnf install -y webkit2gtk4.1-devel openssl-devel curl wget file \
  libappindicator-gtk3-devel librsvg2-devel libxdo-devel gcc gcc-c++ make
```

Build:

```sh
npm ci
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build -- --bundles rpm
```

Result: `src-tauri/target/release/bundle/rpm/plainfold-<version>-1.x86_64.rpm`

Install test:

```sh
sudo dnf install ./src-tauri/target/release/bundle/rpm/plainfold-<version>-1.x86_64.rpm
plainfold
```

On first launch, accept the Desktop shortcut prompt and confirm `Plainfold.desktop` appears on the Desktop. Decline on a later clean-profile run and confirm the app does not ask again. Confirm the application-menu entry exists. Then repeat the checklist. Remove with `sudo dnf remove plainfold`.

## macOS

Requirements: macOS, Xcode command-line tools, Node, and Rust.

Build:

```sh
npm ci
npm run tauri build -- --bundles dmg
```

Result: `src-tauri/target/release/bundle/dmg/Plainfold_<version>_<arch>.dmg`

The app bundle is unsigned. On first launch macOS Gatekeeper warns; open it with right-click > Open, or `xattr -dr com.apple.quarantine /Applications/Plainfold.app`. Signing and notarization need an Apple Developer ID and are not configured.

## Windows code signing

Unsigned Windows builds are what trigger the SmartScreen panel in the issue reports: the installer and `Plainfold.exe` carry no Authenticode signature, so Windows shows `App: Plainfold_<version>_x64-setup.exe` and `Publisher: Unknown publisher`.

Releases are signed with the free [SignPath Foundation](https://signpath.org) subscription, which signs open-source projects from their GitHub Actions builds. The certificate is issued by a publicly trusted CA and names `Krisstian Vega-Seyer` as the publisher, matching `bundle.publisher` in `src-tauri/tauri.conf.json`.

### One-time setup

1. Apply at <https://signpath.org/apply> for the project `krisstianseyer/plainfold`. The repository is public and MIT-licensed, and all release jobs run on GitHub-hosted runners, which is what the Foundation requires.
2. Accept the SignPath organization invitation and create the project with slug `plainfold`, linked to the predefined trust build system *GitHub.com*. Install the [SignPath GitHub App](https://github.com/apps/signpath) on the repository.
3. Create the signing policy `release-signing` (the policy slug the workflow passes).
4. Create the artifact configuration `windows-x64` and paste `signpath/artifact-configuration.xml` into it. That file must stay in sync with the staged file names in `.github/workflows/build.yml`.
5. Add the repository secrets `SIGNPATH_API_TOKEN` (an API token for a user with submitter permission on `release-signing`) and `SIGNPATH_ORGANIZATION_ID`.

### What CI does

The Windows job builds, stages three files (`Plainfold.exe`, `Plainfold-Windows-setup.exe`, `Plainfold-Windows.msi`), uploads them as a GitHub artifact, and on a `v*` tag submits them to SignPath. The signed files come back, `Get-AuthenticodeSignature` must report `Valid` for each, and the portable archive is rebuilt from the signed `Plainfold.exe`. `SIGNATURES.txt` records the signer subject beside the release files.

Tag builds fail when `SIGNPATH_API_TOKEN` is missing, so a release cannot silently ship unsigned and re-open the SmartScreen report. Branch and pull-request builds stay unsigned and take no signing quota.

Do not tag a release until step 5 is done.

### Reputation

Signing removes the `Unknown publisher` line and the "unrecognized app" wording. SmartScreen still builds download reputation for the certificate over time; only an EV certificate or Microsoft Trusted Signing clears a fresh certificate immediately, and neither is free. Also report a false positive once per release at <https://www.microsoft.com/en-us/wdsi/filesubmission> if a signed build is still blocked.

## CI

`.github/workflows/build.yml` runs:

- Frontend: `tsc --noEmit` (strict) plus the Node unit tests on Ubuntu 22.04.
- Windows: tests plus NSIS/MSI bundles, the portable folder, SignPath Authenticode signing of all three binaries on `v*` tags, and the `.7z` portable archive with checksum.
- Ubuntu 22.04: tests plus `.deb` and `.AppImage`.
- Fedora container: tests, `.rpm` build, and an RPM install check.
- macOS: tests plus `.dmg` for `aarch64` (macos-15) and `x64` (macos-15-intel).
- Release: pushing a tag `v<version>` makes the release job collect every artifact, generate `SHA256SUMS.txt`, and publish a GitHub Release with all of them.

Artifacts are uploaded per job. A release is only complete after the Windows, Debian-family, and Fedora-family install tests above have been performed on real machines or VMs.

## Verification performed

The results below cover v1.1.27. The v1.2.0 round builds the front-end bundle and the release binary only, so it produces no installers.

This build was verified as follows:

- Windows: NSIS and MSI install, launch, and uninstall passed. NSIS was rebuilt after the desktop-shortcut change; its finish-page Desktop shortcut option is checked by default.
- Ubuntu 24.04 WSL (Debian family): `npm run tauri build -- --bundles deb` produced the package; `apt` install, `ldd` missing-library check, and removal passed.
- Ubuntu 24.04 WSL: 57 unit tests and 9 integration tests pass, including Linux XDG desktop-shortcut parsing, file creation, drag-move index migration, and GFS revision history. The `.deb`/`.rpm` artifacts need a rebuild and a real desktop-session prompt test.
- `.rpm`: `npm run tauri build -- --bundles rpm` invoked `rpmbuild` from the same source; digest, metadata, dependencies, and file list were inspected. The Fedora CI job installs the RPM; launching it on a Fedora desktop remains a VM step.

- Windows 1.6.2 portable: folder assembled from a fresh staging directory with the detailed README; the copy launched and created `Plainfold-data` (WebView2 data plus logs) beside the exe, while the installed copy's `%APPDATA%` and `%LOCALAPPDATA%` folders were untouched.

## Icons

The master icon is `assets/icon-master.png`. Regenerate all platform icons with:

```sh
npm run icon
```

`tauri icon` writes Windows, Linux, macOS, iOS, and Android sizes. Only Windows and Linux are shipped in v1.

## Bundle identifier and publisher

`src-tauri/tauri.conf.json` uses the identifier `com.plainfold.app` and the publisher `Krisstian Vega-Seyer`. The publisher string feeds the NSIS and MSI metadata and must match the SignPath certificate subject, or SmartScreen shows a publisher mismatch. Changing the identifier later changes app data and config folders.
