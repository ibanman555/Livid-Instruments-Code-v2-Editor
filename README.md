# Livid Instruments Code v2 Offline Editor

An offline editor for the Livid Instruments Code v2 USB MIDI controller.

**[Download the Windows x64 editor (.exe)](https://github.com/ibanman555/Livid-Instruments-Code-v2-Editor/raw/refs/heads/main/Code2-Offline-Editor-v0.8-Livid.exe)**

**[Download the macOS v0.8.1 test build (.zip)](https://github.com/ibanman555/Livid-Instruments-Code-v2-Editor/raw/refs/heads/main/Code2-Offline-Editor-v0.8.1-macOS.zip)**

## Connect on Windows

1. Connect the Code v2 over USB. Close any application holding its MIDI ports.
2. Save the executable anywhere, including your Desktop, and double-click it. Microsoft Edge must be installed. The editor opens maximized and scales to the window.
3. Allow MIDI and SysEx access if prompted. Select the Code v2 MIDI port and wait for **Code 2 settings loaded**. If the port list is empty, click **Enable MIDI**. After reconnecting USB, click **Reconnect** to read the settings again.

## Connect on macOS

The v0.8.1 Mac test build supports Apple Silicon and Intel on macOS 13 or later. With Chrome or Edge installed in Applications, unzip the download and open **Code 2 Offline Editor.app**. If macOS blocks the first launch, try opening the app once, then use **System Settings → Privacy & Security → Open Anyway**. [Apple’s steps to open the app](https://support.apple.com/en-us/102445)

Connect the Code v2 over USB, click **Enable MIDI** if needed, then allow MIDI and SysEx access. Select the Code v2 under **MIDI out**. If the editor shows a separate **MIDI In** menu, select the Code v2 there too.

## Edit and save

Click a knob center to edit its rotation, the surrounding ring to edit its LED ring, or the small dot below it to edit the encoder pushbutton and its LED. Click a square button to edit that button. The Inspector shows the selected control’s ID and assignments.

Choose **note** or **cc** and enter the desired number (0–127). With the LED lock enabled, the button LED follows its assignment. Click **save to device** to store the settings. For edited button assignments, the editor checks the controller’s readback before sending the save command. Wait for **Settings saved — controller acknowledged** before disconnecting.

For a file backup, use **save settings to file → create file → Click to Download**. Use **load settings from file → Choose File** to load a saved preset. The **MIDI** tab shows incoming messages, and **MIDI log** exports a diagnostic log.

## Build the macOS app

Run `./macos/build.sh` on a Mac with Go 1.25 or later, Python 3, and Xcode Command Line Tools. The script reuses the editor assets in the Windows v0.8 executable and writes the universal ZIP to `macos/dist/`.

Based on the [original Livid Instruments Online Editor](https://github.com/LividInstruments/Livid-Online-Editor).

**v0.8 executable SHA-256** `ccec4c84d74e0668c2adbe53d04bd69c6ba6d910b5304264b8061991ee8258f9`
