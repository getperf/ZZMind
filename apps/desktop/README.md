# ZZMind desktop

The Windows desktop app (Tauri 2, NSIS installer, WebView2).

## Requirements

- Node.js and npm
- Rust (`rustup`, the `x86_64-pc-windows-msvc` toolchain)
- Visual Studio 2022 Build Tools with "Desktop development with C++"

Rust builds with the MSVC tools, so load the Build Tools developer shell into the PowerShell you run the commands below in:

```
& "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\Common7\Tools\Launch-VsDevShell.ps1" -Arch amd64 -SkipAutomaticLocation
```

Without it, or in the shell of an install whose C++ tools are incomplete, the build stops with `LNK1104: cannot open file 'msvcrt.lib'` or `C1083: Cannot open include file: 'excpt.h'`. With more than one Visual Studio installed, the Start menu has a **Developer PowerShell for VS 2022** for each, and they are not alike: use the install that has `VC\Tools\MSVC\<version>\include\excpt.h` and `lib\x64\msvcrt.lib`, such as Build Tools with the command above. To see which one a shell has loaded:

```
$env:INCLUDE -split ';' | Select-String MSVC
```

## Run

From the repository root:

```
npm install
npm run dev:desktop
```

This starts the page on `http://127.0.0.1:4178` and opens the app on it; a change to the page reloads it, a change to the Rust side rebuilds the app. (In `apps/desktop` the same script is `npm run dev`.)

## Build the installer

```
npm run build:desktop
```

The setup EXE is written to `apps/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`. `cargo test` in `apps/desktop/src-tauri` runs the Rust tests.

## Build a test MSIX

For trying the app as a packaged Windows app (as the Microsoft Store would install it). It needs the Windows SDK (MakeAppx, MakePri, SignTool). In the developer shell, from the repository root:

```
.\apps\desktop\msix\New-Msix.ps1
```

It builds `zzmind.exe`, packages it with `apps/desktop/msix/AppxManifest.xml` and signs it with a self-signed certificate, `CN=ZZMind Development`, made in CurrentUser\My the first time and used again after (its key cannot leave this PC: keep it, or the next package cannot update an installed one). The version is `package.json`'s with `.0`; give `-Version 0.1.0.1` and up to update an installed test package. `-SkipBuild` packages the `zzmind.exe` already built.

The package, `ZZMind-Test.cer`, `SHA256SUMS.txt`, `BUILD-INFO.txt` and `INSTALL-ja.txt` (the steps on the test PC) are written to `src-tauri/target/msix/<version>/`. To install: trust the certificate once, as administrator, then install the package as the user:

```
Import-Certificate -FilePath .\ZZMind-Test.cer -CertStoreLocation Cert:\LocalMachine\TrustedPeople
Add-AppxPackage -Path .\ZZMind_<version>_x64.msix
```

For the Microsoft Store, `-Store` packages with the identity reserved in Partner Center (`Getperf.ZZMind`) and leaves the package unsigned: the Store signs it. The last part of the version must be 0. It is written to `src-tauri/target/msix-store/<version>/`; check it with the Windows App Certification Kit before submitting, as administrator:

```
.\apps\desktop\msix\Run-Wack.ps1 -PackagePath <the .msix>
```

The package needs Windows 11 (it has WebView2). It adds ZZMind to Explorer's "Open with" for `.md` files, without taking the default app, and the command `zzmind`. Settings, recent files and drafts stay in `%LOCALAPPDATA%\net.getperf.zzmind` when that folder is already there from the setup, shared with it; otherwise they go to the package's own folder under `%LOCALAPPDATA%\Packages\`, removed with it.

## Install

Run `ZZMind_<version>_x64-setup.exe`. It installs for the current user, with ZZMind in the Start menu; it downloads WebView2 if Windows does not have it. Uninstall from Windows Settings > Apps.

To open a map: 開く (Ctrl+O), the recent files, `zzmind.exe map.md`, or drop one `.md` file from Explorer on the window.
