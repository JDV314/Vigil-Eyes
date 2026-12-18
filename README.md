# Vigil Eyes

**An overengineered local storage manager and transparent trojan/virus checker.**

Vigil Eyes is lightweight, fast, and built on a strict honesty-first rule: **it is not an autonomous antivirus.** It will never silently delete or quarantine your files without your explicit confirmation. Instead, it shows you the exact file and reason behind every detection, separates likely false positives from higher-risk items, and leaves the final decision to you.

---

## Core Philosophy

- **Never Deletes Without Permission:** Flagged files stay untouched at their original path until you explicitly choose to open their location, quarantine them, or delete them.
- **Transparent Detections:** Shows the exact executable, file path, and signal that triggered a flag—no hidden "black box" verdicts.
- **False-Positive Aware:** Explicitly warns you when a flagged item may be a false positive so you can double-check before removing legitimate software or system utilities.
- **Lightweight & Fast:** Rapid filesystem indexing and low-overhead process inspection without heavy background bloat.

---

## Features

### 1. Local Endpoint Protection Dashboard
- **Flexible Scan Modes:** Run a **Full Scan**, **Quick Scan**, or **Processes Only** against any drive or directory target (with quick helpers like **PC Shortcut** and **Test Sample**).
- **Live Telemetry:** Track scan progress, files scanned (count & total size), active processes checked, active/total threats detected, and elapsed time.
- **Local File Tree:** Jump between `Workspace`, `Home`, `Downloads`, `Temp`, and local drives with inline size bars.
- **Scan & Process Logs:** Timestamped event console filterable by `All`, `Threats`, `Process`, and `Actions`.

![Vigil Eyes Dashboard](public/assets/previewassets/image_773ef237.png)

### 2. Overengineered Storage Manager
- **High-Speed Disk Indexing:** Rapidly scans tens of thousands of entries (with configurable entry caps) and summarizes **Total Disk Space**, **Space Used**, **Space Free**, and **Selected Target Size**.
- **Real-Time Scan & Location Tracking:** Watch exactly where Vigil Eyes is scanning your computer in real time, with synchronized live highlights across both the folder tree and treemap.
- **Tree View & File View:** Inspect folders and files sorted by `% of Parent`, `Size`, `Items`, `Files`, and `Modified` date, with instant search filtering.
- **Interactive Treemap Visualization:** Color-coded heatmap (`Smaller` to `Larger` plus `Free` space) to spot space hogs at a glance—click to select items or double-click folders to drill down.
- **Direct Scan Integration:** Use **Set Scan Target** or **Locate** straight from the storage explorer.

![Vigil Eyes Real-Time Scan Tracking](public/assets/previewassets/ex_4548eccb.gif)

![Vigil Eyes Storage Manager and Treemap](public/assets/previewassets/image_277879c5.png)

### 3. Running Processes Inspector
- Lists active processes with **PID**, **Process Name**, **Executable Pathway**, **CPU %**, **MEM %**, **Status**, and **Location**.
- Filter between **All** and **Flagged** processes or search by PID and file path.

![Vigil Eyes Running Processes Inspector](public/assets/previewassets/image_8777d7a9.png)

### 4. Scan Summary Report (False-Positive Triage)
- Generates a structured post-scan report separating **necessary deletions** from **likely false positives**.
- Displays what file caused the alert and why, giving you full context to verify before taking action.

![Vigil Eyes Scan Summary Report](public/assets/previewassets/image_e4d0506a.png)

### 5. Quarantine Vault
- Non-executable local vault for safely isolating suspicious payloads.
- Files are **never** moved to quarantine automatically—items only enter the vault when you manually instruct Vigil Eyes to isolate them.

![Vigil Eyes Quarantine Vault](public/assets/previewassets/image_eb939e8e.png)

### 6. Highly Customizable Workspace (Themes, Colors, Backgrounds & Sound Effects)
Vigil Eyes lets you tailor almost every visual and audio detail of your workspace from **Settings**:
- **Light & Dark Modes + Surface Palettes:** Switch between Light and Dark mode, choose built-in presets (**Classic Obsidian**, **Pure B&W**, **Steel Carbon**), or pick your own **Custom** surface hex colors.
- **Custom Background Wallpaper:** Upload any image and crop it directly inside the app to frame your own workspace background.
- **Custom Notification Sound Effects:** Choose from built-in alert sounds (or click **Surprise Me**), preview audio, or **upload your own custom sound effects**.
- **Motion & Geometry Controls:** Adjust indicator animation speed (**Smooth** / **Fast**), fine-tune **Border Roundness** from `0px` to `Max`, or **Reset** to defaults anytime.

![Vigil Eyes Theme Customizer](public/assets/previewassets/image_8bd1011d.png)

---

## How User-Confirmed Remediation Works

1. **Choose a Target & Scan:** Select a drive or folder and run a `Full Scan`, `Quick Scan`, or `Processes Only` check.
2. **Review the Summary Report:** Inspect flagged files and review which items are marked as likely false positives versus high-confidence threats.
3. **Verify Before Acting:** Double-check the exact file path and reason for the flag (or open the file's location).
4. **Decide:** Manually choose to **Keep / Ignore**, **Quarantine** into the non-executable vault, or **Delete**.

---

## Download & Installation

Vigil Eyes comes with its own installer—no command-line setup required.

1. Go directly to the **Releases** page of this repository.
2. Download the latest installer package.
3. Run the installer and launch **Vigil Eyes**.

---

## Inspiration & Support

Vigil Eyes's high-speed storage explorer and interactive treemap workflow are **heavily inspired by [WizTree](https://antibody-software.com/wiztree.php)**.

If you appreciate what WizTree pioneered, please consider supporting its developers directly here:  
👉 **[Donate to WizTree](https://antibody-software.com/wiztreedonate.php)** (`https://antibody-software.com/wiztreedonate.php`)

---

## Disclaimer

Vigil Eyes is a storage management and heuristic inspection tool—**not a replacement for a full real-time antivirus suite.** Always double-check flagged files and verify potential false positives before deleting or quarantining data, especially inside system or application directories.
