<p align="center">
  <img src="../assets/FluoForge-logo-Github-viridis.svg" alt="FluoForge logo" width="360">
</p>

# FluoForge user manual

FluoForge is a figure editor for multichannel fluorescence microscopy that runs in your web browser. You import TIFF stacks straight from ImageJ/Fiji (or JPEG/PNG/BMP, and plots as SVG, PDF, EPS, EMF or WMF), choose which channels to show and how bright they are, lay the panels out on a page, add scale bars, insets, arrows, shapes and labels, and export a publication figure as TIFF, PNG, SVG or PDF. The original image data is kept inside the project, so every display setting stays editable, and every export is made again from the original pixels.

The figure below was made in FluoForge from two confocal Z stacks with four channels each:
- **A–J:** a [quick figure](#7-quick-figure-split-channel-montage) of each stack.
- **K:** a magnified [inset](#13-insets).
- **L:** a [3D view](#3d-view-of-a-z-stack).
- **M:** [orthogonal views](#orthogonal-views-of-a-z-stack).
- **Finishing:** [scale bars](#12-scale-bars) and [panel letters](#panel-letters).

The rest of this manual shows how.

![Finished example figure: rows A–D and E–H show the nuclei, membrane and marker 2 channels of two Z stacks and their merges, named on black bands above the top row, with 20 µm scale bars; I is a magnified inset of D with a 10 µm scale bar; J is a 3D view of the first stack with its wireframe box and X/Y/Z axes; K shows orthogonal views of the second stack with a yellow crosshair](images/example-figure.jpg)

**How to read this manual.**
- **Screenshots:** red frames and numbered red markers point at what the text explains.
- **Recordings:** the moving pictures (GIF) show an action from start to finish, with a drawn mouse pointer. A red caption names each step.
- **First time?** Read [Your first figure in ten minutes](#2-your-first-figure-in-ten-minutes), then come back to the sections you need.

## Contents

**Part I: Getting started**
1. [Starting FluoForge](#1-starting-fluoforge)
2. [Your first figure in ten minutes](#2-your-first-figure-in-ten-minutes)
3. [The workspace](#3-the-workspace)

**Part II: Images**

4. [Importing images and plots](#4-importing-images-and-plots)
5. [Channels, contrast and calibration](#5-channels-contrast-and-calibration)
6. [Z stacks and time series](#6-z-stacks-and-time-series), with the [3D view](#3d-view-of-a-z-stack), [orthogonal views](#orthogonal-views-of-a-z-stack) and [series montage](#series-montage-a-strip-or-grid-of-slices-or-frames)

**Part III: Layout**

7. [Quick figure (split-channel montage)](#7-quick-figure-split-channel-montage)
8. [Laying out panels with the Grid tool](#8-laying-out-panels-with-the-grid-tool), with [panel letters](#panel-letters)
9. [Selecting, moving, aligning and locking](#9-selecting-moving-aligning-and-locking)
10. [Cropping an image](#10-cropping-an-image)
11. [Pages and document settings](#11-pages-and-document-settings)

**Part IV: Annotating**

12. [Scale bars](#12-scale-bars)
13. [Insets](#13-insets)
14. [Shapes, paths and freehand drawing](#14-shapes-paths-and-freehand-drawing)
15. [Annotations (arrows, markers, ROIs, linked labels)](#15-annotations-arrows-markers-rois-linked-labels)
16. [Text, captions and panel labels](#16-text-captions-and-panel-labels)

**Part V: Saving and exporting**

17. [Layers and History](#17-layers-and-history)
18. [Saving, versions and recovery](#18-saving-versions-and-recovery)
19. [Exporting the figure](#19-exporting-the-figure)

**Part VI: Customising and reference**

20. [Themes, colour-vision preview and preferences](#20-themes-colour-vision-preview-and-preferences)
21. [Keyboard shortcuts](#21-keyboard-shortcuts)
22. [Tips and troubleshooting](#22-tips-and-troubleshooting)

---

# Part I: Getting started

## 1. Starting FluoForge

FluoForge is a static web page with nothing to install. Use it online at its published address, or start a local web server in the project folder and open the page:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8765/` in Chrome, Edge or Firefox. Chrome and Edge can also save a project back into the same file (see [Saving](#18-saving-versions-and-recovery)).

FluoForge works offline. Every library and font it needs is included in the project folder, so it runs without an internet connection and behind an institute firewall. The page also refuses to load anything from another website: your images never leave your computer.

### Installing and working offline

- **Starts with the network off.** On the first visit, the browser keeps a copy of every file FluoForge needs (about 11 MB of browser storage, counted in the **Browser storage** line). From then on, FluoForge starts and works with no network, from the same address, for example on a laptop away from the institute network.
- **Install it as an app** (Chrome and Edge). Use the install icon at the end of the address bar, or the browser menu (Chrome: **Cast, save and share ▸ Install page as app**; Edge: **Apps ▸ Install this site as an app**). FluoForge then has its own window and its own entry in the Start menu, the dock or the applications list.
- **Open `.fluoforge` files from the file manager.** Once installed, FluoForge is offered for `.fluoforge` files: double-click one, or use **Open with ▸ FluoForge**. The system may ask the first time. Each file opens in a new FluoForge window, so the figure you were working on is not replaced. This works offline too. Firefox and Safari keep FluoForge for offline use but cannot install it with file opening.
- **Updates.** When a new version is published, FluoForge downloads it in the background and shows **Update available, reload** next to its version in the top bar. The version you are using keeps working until you press it, so you can finish first.
  - If the figure has unsaved changes, FluoForge asks before reloading. A recovery copy is kept and offered when FluoForge starts, but saving first is safer.
  - Closing every FluoForge window or tab also switches to the new version the next time you start it.
- **Where it works.** Offline start and installation need the page to come from `https://` or from your own computer (`http://127.0.0.1` or `http://localhost`), as browsers allow them only there. Served over plain `http://` from another computer, FluoForge works as before, online only.

### The start screen

The workspace starts empty:

![The start screen. 1: Create figure; 2: Open project; 3: Open sample figure; 4: Take the tour](images/start-screen.png)

1. **Create figure** starts a figure at the page size you choose (below).
2. **Open project** continues one you saved.
3. **Open sample figure** makes a ready-made figure to try things out: a quick figure of a three-channel image (nuclei, actin and spots, then the merge) with a 20 µm scale bar and a caption. The image is synthetic, made by FluoForge (`scripts/make-sample.mjs`), and it is calibrated at 0.2 µm per pixel. Like any new figure, it is not saved until you save it. It is also in the File menu.
4. **Take the tour**: five short steps (importing, channels, quick figure, scale bar and export), each shown beside its control. With no figure open, it opens the sample figure first, so that every control it points at is there to try. Use Next and Back (or → and ←), and Skip tour or Esc to close it. The app stays usable while the tour is open. Once you finish or skip it, or click **No thanks**, the empty screen stops offering it; **View ▸ Take the tour** starts it again.

You can also:

- **Drop image files** on the empty workspace (or choose **File ▸ Import images and plots…**): FluoForge makes a figure whose page fits them. Each image keeps its size; up to three go in a row, more in a grid, 0.2 cm apart with a 0.5 cm margin, at 300 dpi in cm. The figure is named after the first file. Change the page later in [Document settings](#11-pages-and-document-settings).
- **Recent projects** (Chrome and Edge): the last eight projects you opened or saved are listed under the buttons. Click one to open it again. The first time in a session, the browser asks whether FluoForge may open the file. The × button removes a project from the list; the file itself is not touched. The list is kept in this browser only. Firefox and Safari cannot reopen a file without asking you to pick it, so they do not show this list.

### Creating a figure

**Create figure** asks for the page. Here a journal and one of its widths are chosen: the width is filled in, and the line below gives the journal's limits and where they come from.

![The Create a figure dialog: project name, Journal set to Nature, Width preset set to single column (89 mm), the journal's limits and source, width 8.9 cm, height, unit, DPI and pages](images/create-figure.png)

| Field | Meaning |
|---|---|
| Project name | Used for the project file and every export file name. |
| Journal / Width preset | Optional. Choose a journal (Nature, Science, Cell Press, PNAS, JCI, PLOS ONE or JCB) or **Generic** (85, 114 or 174 mm), and one of its figure widths, such as single column, 1.5 column, double column or full page: the width and height are filled in, in cm, with the height kept within the journal's maximum. The line below gives the journal's text sizes, resolution and formats, and the author guidelines they were read from, with the date. The [figure check](#checking-the-figure-before-export) then uses the journal's text limits. Only values stated in each journal's guidelines are included; journals whose guidelines could not be read are not listed. The presets are in `presets/journals.json`. |
| Width / Height | Page size, in the chosen unit. The default 21 × 14.8 cm is A5 landscape (half an A4 page). |
| Unit | Millimetres, cm, inches or pixels. Changing it converts the width and height already typed: 21 × 29.7 cm become 210 × 297 mm, 8.27 × 11.69 inches, or 2480 × 3508 pixels at 300 DPI. A journal width chosen while the unit is mm fills the size in mm. |
| DPI | Output resolution. At 300 DPI a 21 cm page is 2480 pixels wide. Size fields in the editor show mm and pt at this resolution (or pixels, see [Preferences](#preferences)). |
| Pages | Number of pages (all the same size). You can add pages later. |

Everything except the name can be changed later in [Document settings](#11-pages-and-document-settings).

### Templates

A template is a figure without its images: the layout, styles and labels, with an empty frame where each image was. **File ▸ New from template…** starts a figure from one. Its dialog lists [your own templates](#my-templates) first, then the built-in ones, each with a small preview, and explains in three steps how to make your own.

![The New figure from a template dialog: My templates with Save as a file…, Rename and Delete, the warning about clearing the site data, then the built-in templates with their previews](images/templates.png)

An empty frame is a dashed box that says what it waits for. Drop an image file on it, or select it and click **Fill frame…** in the options bar. Empty frames are not exported, and the [figure check](#checking-the-figure-before-export) lists them.

Five templates are built in:

| Template | What it holds |
|---|---|
| Single image with inset | One image and a magnified inset beside it, with its outline on the image. Dropping the image fills the inset from the outline. Both are lettered A and B. |
| Split channels | Three channel panels in grey and their merge, in a grid with column labels. One file fills all four, each panel with its channel. |
| 2 × 3 comparison | Two rows of three panels in a [comparison group](#comparison-groups) (same range, LUT and gamma), lettered. Each frame takes its own file. |
| Time series strip | Five panels of one time series, spread from the first time point to the last. The labels name the frame each panel shows. |
| Z series strip | Five panels of one Z stack, spread from the first slice to the last, labelled with their slice. |

**File ▸ Save as template…** saves the open figure as a template, in one of two places:
- **Save as a file…** makes a `.fftemplate.json` file on disk. Chrome and Edge ask where to save it; other browsers put it in the Downloads folder. A file can be kept, copied to another computer and shared.
- **Save in this browser** adds it to [My templates](#my-templates), one click away in **New from template…**. If the name is already there, FluoForge asks before replacing it.

- **What it keeps:** the layout, styles and labels: text, shapes, grids, letters and their style, inset outlines, scale bars, comparison groups and quick-figure rows.
- **What it leaves out:** every image becomes an empty frame, and no image data, file names or pixel sizes are kept.
- **Channel settings:** a frame remembers its image's channel settings (names, LUTs, ranges, gamma). When you drop a file whose channels have the same names, FluoForge offers to use them again.
- **The dialog:** a preview of the template and its **Name** (the figure's name by default; it also names the file).

#### My templates

The templates saved with **Save in this browser** are listed under **My templates** in the **New from template…** dialog, newest first. Choose one and click **Create**. Each has three buttons:
- **Save as a file…** makes the same `.fftemplate.json` file as Save as template does.
- **Rename** changes its name, which is also the name of the figures made from it.
- **Delete** asks first, then removes it from this browser. Files saved from it are not touched.

> **Templates kept in this browser are deleted if you clear its site data (cache, cookies and site data). Save them as files to keep them.** They are also only in this browser on this computer, and never leave it.

A template that this version cannot open (from a newer FluoForge, for example) stays in the list with the reason. It can still be saved as a file or deleted.

#### Template files

**Open a template file…** in the New from template dialog adds the file to the list as a choice of its own, with its preview, so you can check it before **Create** opens it. A file that is not a template, or that holds image data, is refused with a message.

#### Making and reusing a template

1. **Make**: build a figure with your images, laid out and labelled as you want it.
2. **Save**: in the **File** menu, choose **Save as template…**, name the template and click **Save as a file…** (a `.fftemplate.json` file, kept where you save it) or **Save in this browser** (kept in My templates).
3. **Reuse**: in the **File** menu, choose **New from template…**, choose the template under **My templates** or click **Open a template file…** and choose the file, then click **Create**. Drop an image file on each empty frame (or select a frame and click **Fill frame…**).

*Example.* You make the same figure for every experiment: a 4-channel image as a quick figure (four channels and a merge), with a 20 µm scale bar and the letters A to E.
1. Build it once with the first experiment's image.
2. Choose **File ▸ Save as template…**, name it "Four channels" and click **Save in this browser**.
3. For the next experiment, choose **File ▸ New from template…**, then *Four channels* under **My templates**, then **Create**.
4. Drop the new image on one panel. The whole row fills, each panel with its channel, and the scale bar and letters are already in place.

If the new file's channels have the same names, FluoForge offers to keep the LUTs and ranges you used.

## 2. Your first figure in ten minutes

This walk-through makes a two-condition figure from two Z stacks, as in the example at the top. Every step links to the section that explains it in full.

**1. Import the images.** Drop the TIFF files on the empty workspace, or choose **File ▸ Import images and plots…**. FluoForge makes a page that fits them and reads each file's channels, colours, display ranges and pixel size.

![Recording: File ▸ Import images and plots… on the empty workspace; two images arrive on a page that fits them, and the first one's Channels panel opens](images/import.gif)

**2. Check the channels.** Click an image: the **Channels** panel on the right shows each channel. Turn channels on or off, choose their colours and set their display ranges ([section 5](#5-channels-contrast-and-calibration)). A Z stack shows its maximum projection; choose a single slice in **Z display** if you prefer ([section 6](#6-z-stacks-and-time-series)).

**3. Make the panels.** Select the images and choose **Image ▸ Quick figure…**, then **Create**. Each image becomes a row with one panel per channel and a merge, with column headers. The panels stay linked: a change of range on one is made on all the panels of its row ([section 7](#7-quick-figure-split-channel-montage)).

![Recording: Image ▸ Quick figure…, the dialog with its channels, merges and gap, then Create: one panel per channel and the merge, with coloured headers](images/quick-figure.gif)

**4. Add scale bars.** Select the merge panels, choose the **Scale bar** tool (S), type the length in µm and click **Attach to corner** ([section 12](#12-scale-bars)).

**5. Letter the panels.** Select every panel and choose **Arrange ▸ Panel letters…**: A, B, C… in reading order, renumbered when panels move ([Panel letters](#panel-letters)).

**6. Check and export.** The **Check figure** panel lists what a reviewer would notice: a missing scale bar, red and green in one merge, text too small for the journal. Then **Export ▸ Export…** writes TIFF, PNG, SVG or PDF from the original pixels ([section 19](#19-exporting-the-figure)).

**7. Save.** **File ▸ Save project** (Ctrl+S) writes a `.fluoforge` file holding the figure and a copy of every image, so you can come back and change anything ([section 18](#18-saving-versions-and-recovery)).

## 3. The workspace

![The workspace, numbered: 1 the menu bar; 2 the quick controls; 3 the options bar; 4 the tool rail; 5 the canvas with the page; 6 the Inspector, here with the Channels panel of the selected image](images/workspace.jpg)

1. **Menu bar.** Its menus:
   - **File:** new figure, templates, open, save, versions, import, **Document settings…** and preferences.
   - **Edit:** undo, redo, copy, paste, duplicate, delete, select all on the page and copy for other software.
   - **View:** zoom, fit page, rulers, snapping, guides, the colour-vision preview, the theme, the panels kept open, the **command palette** and the **keyboard shortcuts**.
   - **Arrange:** align, distribute, group, crop to shape, the stacking order, **Grid…**, **Panel letters…**, lock position and add page.
   - **Image:** import, replace, **Quick figure…**, **Series montage…**, 3D view, display settings, crop and image info.
   - **Export.**

   Using the menus:
   - **Mouse:** a menu opens with a click; pointing at the next one opens it.
   - **Keyboard:** Tab to the menu bar; ← and → move between the menus, ↓ or Enter opens one, ↑ and ↓ move in it, Enter chooses and Esc closes it.
   - **What items show:** items with a shortcut show it, and an item that does not apply to the selection is greyed out.

   The figure's name and its save state are in the middle of the bar. Next to them, **Images: …** gives the memory the figure's images use; point at it for the details.
2. **Quick controls** (right of the top bar, always in view): **Undo** and **Redo**, zoom (− / + / 1:1 / fit the selection), the page menu and **Add page**, the [colour-vision preview](#colour-vision-and-grey-scale-preview) (the eye), **Copy out** and **Preferences**.
3. **Options bar.** What is selected, its exact position, size and rotation, and the actions that apply to it; **Align** and **Display** open small menus. With nothing selected it names the active tool and says, in one line, how to use it and where its options are. See [section 9](#9-selecting-moving-aligning-and-locking).
4. **Tool rail.** The tools:

   | Tool | Key | What it makes |
   |---|---|---|
   | **Select** | V | Selects and moves objects. |
   | **Hand** | H | Drag to scroll the page. |
   | **Crop** | C | A crop of the image. |
   | **Inset** | I | A magnified inset. |
   | **Text** | T | A text box. |
   | **Scale bar** | S | A scale bar. |
   | **Panel label** | L | Channel and condition labels. |
   | **Annotate** | A | Arrows, markers and ROIs. |
   | **Shape** | R | Boxes, ellipses, lines, arrows, triangles and stars. |
   | **Pen / Path** | P | Paths and arrows. |
   | **Freehand** | B | A line drawn by hand. |

   - **Names:** each button shows its key; pointing at it, or reaching it with Tab, shows its name.
   - **Icons:** they say what each tool makes. The Scale bar icon shows "10 µm" above its bar, Shape a rectangle and a circle, Annotate an arrow, an arrowhead and its labels.
   - **Figure commands:** below the tools, after a line: **Grid** (rows and columns of panels, with labels), **Quick figure** (a row of single-channel panels and their merge) and **Series montage** (a strip of slices or time points from one stack). Each does exactly what its menu item does. They are not tools, so the tool in use stays.
5. **Canvas.** The white page(s) on a checkered pasteboard, with rulers along the top and left. Objects left on the pasteboard are kept in the project but are not exported.
   - **An infinite pasteboard.** The pasteboard has no edge: an object is drawn whole wherever it lies, also while you drag it, so you can park images next to the figure while you build it and drag them in later. Scroll (or use the Hand tool, `H`) to reach it; the scroll bars reach one screen beyond the page and the farthest object.
   - **Every zoom works**, up to 2000 %: only the part in view is drawn.
6. **Inspector.** It has three tabs:
   - **Properties:** the panel of the active tool or of the selection (Channels for an image, Text for a text box, and so on) and **Check figure**.
   - **Layers** and **History**: a tab each. ← and → move between the tabs.

   Arranging its panels:
   - Click a panel's title to collapse it to its title or open it again; the button at the top right collapses them all. Which panels are collapsed is remembered.
   - **Choosing a tool opens its panel**: its tab, the panel unfolded and scrolled into view, also when it is kept on the left or shown there as an icon. The keyboard focus stays where it was, so the next shortcut still works. A panel you collapsed stays collapsed for next time; the tool opens it again when you choose it.
   - Selecting objects never opens, closes or moves a panel.
   - Drag the Inspector's left edge to make it wider or narrower.
   - In a window narrower than 1100 px the Inspector is a drawer: see [On a tablet](#on-a-tablet).

   The page size, unit and resolution are in **File ▸ Document settings…** ([section 11](#11-pages-and-document-settings)).

**Zoom.**
- **The − and + buttons** (or the `-`, `+` and `0` keys) zoom around the selected object, or around the centre of the view when nothing is selected.
- **Ctrl + mouse wheel** zooms around the selection or the cursor.
- **1:1** returns to 100 %.
- **Fit page** (its button next to Fit selection, or Ctrl+0) fits the page in view, centred.
- **Fit selection** (Shift+2) fits the selection in the view.
- **View ▸ Fit all** (Shift+1) fits the pages and every object, also one far from the page.
- **Lost in the work area?** Fit page brings the page back. Right-clicking an empty spot of the page also offers **Fit page** and **Fit all**.

**Messages** appear in the middle of the window, in large text:
- **Information** closes after 5 seconds. Click it, its **×** or press **Esc** to close it sooner.
- **A warning** is headed "Warning", for example an image without a pixel size for a scale bar, or browser storage full. It stays until you close it, even when another message comes after it.
- **Errors** stay too, with **Copy details** and **Dismiss**.

Messages never take the keyboard focus from the figure. When opening an image file or a project, or making or drawing a 3D view, takes more than half a second, a **please wait** box says what is happening ("Opening cells.tif…") until it is done. Quick actions show nothing.

### Keeping panels open

Any panel can stay open whatever is selected and whichever tool is active, on the left of the canvas or at the top of Properties:

![Recording: the Channels panel is dragged by its title bar to the left of the canvas; it stays there when the selection is cleared](images/panels-kept-open.gif)

- **On the left.** Drag the panel's title bar (by its dots, or anywhere on it) to the left of the canvas.
  - You can also drag a tool from the rail there (its panel comes), or the **Layers** or **History** tab.
  - The left side appears and widens to fit the panel; the canvas takes the rest.
  - Several panels stack there: drag them to change their order.
- **At the top of Properties**: drag the title bar to the top of the Properties tab.
- **Back where it was**: drag it anywhere else in the Inspector, or click its **×** button. Properties shows it again only when its tool or the selection needs it; Layers and History go back to their tabs.

The buttons on each title bar do the same: keep it open on the left, keep it at the top of Properties (the pin) and put it back.

**From the keyboard**, on a panel's title (or on the Layers or History tab):
- **Alt+←:** keep it open on the left.
- **Alt+→:** keep it at the top of Properties.
- **Alt+↑ and Alt+↓:** move it up or down its side.
- **Alt+Backspace:** put it back.

**View ▸ Panels kept open** lists every panel; choosing one keeps it on the left or puts it back.

A tool whose panel is kept open has a dot on its button, and the options bar says where its options are. When the panel the tool or the selection needs is on the left, Properties says so, with a **Show** button.

**The left side's width and layout.**
- **Width:** drag the left side's right edge (or press ← and → on it).
- **Reduce all:** its button reduces its panels to their titles.
- **As icons:** its **«** button (or **View ▸ Left side as icons**) shows the panels as a column of icons. Click an icon to open its panel beside it; Esc or a click elsewhere closes it.
- **Remembered:** the layout is kept in this browser; **View ▸ Reset panel layout** puts every panel back where it was, unfolded. To keep several layouts, see [Workspaces](#workspaces).

*Example.* You are adding scale bars and labels to many panels: keep **Scale bar** and **Text** open on the left and **Check figure** at the top of Properties. Their options and the findings stay in view while you select one image after another.

### Workspaces

A workspace is a panel layout saved under a name, for example one for adding labels and one for checking the figure. The **Workspace** list of the **View** menu switches between them.

![The View menu: the Workspace list with Default, Labels (in use) and Review, then Save workspace as… and Manage workspaces…](images/workspaces.png)

- **What it holds:** where each panel is, their order, the left side as icons, the widths of both sides and which panels are folded. It does not hold the theme.
- **Save one:** arrange the panels, then choose **View ▸ Save workspace as…** and type a name. If the name is already there, FluoForge asks before replacing it.
- **Switch:** choose it in the **View** menu, or type "workspace" in the [command palette](#21-keyboard-shortcuts) (`Ctrl+K`).
- **Change one:** moving a panel does not change the saved workspace; the menu shows **(changed)** beside its name. Choose it again to put the panels back, or save it again under the same name to keep the change. Switching does not ask: a layout that was not saved is lost.
- **Default** is built in: every panel where it was at first, unfolded. It cannot be replaced or deleted.

**View ▸ Manage workspaces…** lists the ones you saved:
- **Export…** saves one as a `.ffworkspace.json` file, to share it or move it to another computer.
- **Rename** changes its name. **Delete** asks first; the panels stay where they are.
- **Import…** adds one from a file. A file that is not a workspace is refused with a message.

> **Workspaces are kept in this browser and are deleted if you clear its site data (cache, cookies and site data). Export them as files to keep them.**

### On a tablet

FluoForge works on a tablet with a pen, in the browser. The full layout needs a screen at least 1100 px wide (a large tablet in landscape); on a narrower screen the Inspector becomes a drawer.

- **A pen** works as the mouse: touch an object to select it, drag to move it or to draw with the active tool.
- **One finger** works as the mouse too, after a very short wait. Tap an object to select it, drag it to move it. On an empty spot of the grey pasteboard around the page (with the Select tool), or with the **Hand** tool (H), one finger scrolls the view.
- **Two fingers** zoom and scroll the view: pinch them apart or together to zoom around the point between them, and move them together to scroll. Two fingers never select, move or change anything, and nothing goes into the History.
- **Below 1100 px wide** the Inspector does not take room from the canvas.
  - It slides in over the right of the canvas when you press the **Inspector** button at the right end of the top bar.
  - It slides out with the same button, its **×** or **Esc**.
  - A command that needs one of its panels (Grid, Panel letters, Check figure…) opens it.
  - Choosing a tool does not open it, so the canvas stays free to draw on; the tool's panel is ready, unfolded, when you open the Inspector.
- **Phones are not supported**: on a touch screen less than 600 px on its short side, FluoForge says so in a large warning when it starts. **Continue anyway** closes it.

---

# Part II: Images

## 4. Importing images and plots

Choose **File ▸ Import images and plots…** (you can choose several files at once), or drop files on the canvas. With no figure open, the files start a new figure whose page fits them (see [The start screen](#the-start-screen)). Supported formats:

| Format | What FluoForge reads |
|---|---|
| TIFF (8-, 12-, 16- or 32-bit, one page per channel) | Every channel at full bit depth, plus what ImageJ/Fiji saved: channel colours (LUTs), per-channel display ranges, channel labels and pixel size (µm/px). 32-bit float and signed 16-bit images keep their exact values, negative ones included; packed 12-bit camera files show as 12-bit. |
| RGB TIFF (8- or 16-bit) | Three channels, Red, Green and Blue, each with its colour. 8-bit RGB is shown at its full 0–255 range. |
| OME-TIFF (`.ome.tif`, from Bio-Formats, Fiji, OMERO and many microscopes) | Channels, Z slices and time frames in the file's dimension order, pixel size with its unit (nm, µm, mm, ...), Z step, channel names and colours, and the bit depth the file states (12-bit data in a 16-bit file shows as 12-bit). If the file holds several images (series), the first is shown. |
| ImageJ hyperstacks (channels × Z slices × time frames) | See [Z stacks and time series](#6-z-stacks-and-time-series). |
| CZI, LIF, ND2 and other microscope formats | Not read directly: a browser cannot decode them. Convert them to OME-TIFF in Fiji (see [Converting microscope files](#converting-microscope-files)). |
| JPEG, PNG, BMP | Three channels (red, green, blue) shown at their full 0–255 range. PNG transparency is kept. These files carry no pixel size; enter it by hand to use scale bars. |
| SVG (`.svg`, `.svgz`: graphs from R, Python, Prism and other tools) | A vector panel that stays vector in SVG and PDF export. See [Vector panels](#vector-panels-svg-pdf-eps-emf-and-wmf). |
| PDF | One page, as a vector panel (it stays vector in SVG and PDF export), or rasterised at the document's dpi as an image panel. See [Vector panels](#vector-panels-svg-pdf-eps-emf-and-wmf). |
| EPS (`.eps`, `.epsf`, `.epsi`: R, Prism, matplotlib, gnuplot) | A vector panel. See [Vector panels](#vector-panels-svg-pdf-eps-emf-and-wmf). |
| EMF, WMF (`.emf`, `.emz`, `.wmf`, `.wmz`: Prism, Office, R's devEMF) | A vector panel. See [Vector panels](#vector-panels-svg-pdf-eps-emf-and-wmf). |

**How the displayed colours are made.**
- **The method:** it follows Fiji and QuPath. Each channel's value is mapped through *min*, *max* and gamma to one of 256 levels of its colour, and the channels are added together.
- **Shown smaller than its pixels:** each pixel is the average of the source pixels it covers, so fine detail is smoothed rather than turned into false patterns (moiré). This works best when an image is reduced to half its size or less; a slight reduction can leave a faint pattern in very fine, regular detail.
- **Shown larger:** every source pixel stays a sharp square.
- **Speed:** the colours are computed in the background, so the sliders stay smooth even for large images.

Images keep their full resolution for export. On screen, very large images (more than 2048 px on the long side) are shown with a reduced preview so that editing stays fast.

### Pasting from other software

What you copy in another application can be pasted straight into the figure with Ctrl+V (Cmd+V on a Mac), as one undo step:

- **A screenshot or a copied picture** (PNG, JPEG…; in a browser, right-click a picture ▸ *Copy image*) becomes an image panel, named "Pasted image.png". It carries no pixel size; enter it by hand to use scale bars.
- **SVG** copied from a text editor or Inkscape, or **a plot copied from a web page** (an SVG drawn in the page, selected and copied), becomes a vector panel named "Pasted plot.svg".
  - It goes through the same checks as an imported SVG: an SVG with scripts or links to other files is refused.
  - A plot copied from a page keeps only what its SVG holds; styles the page's own stylesheet gave it are not copied by the browser.
- **Files copied in a file manager** (TIFF, PDF, EPS, EMF, WMF, SVG, PNG…) are imported as **Import images and plots…** imports them, with their own names.
- **A link to a picture on a web page** is not downloaded (nothing leaves your browser): copy the picture itself instead.

**What browsers cannot paste.** Browsers give web pages only pictures, text and copied files. A PDF page or an EMF picture copied inside Office or Acrobat (not as a file) cannot be pasted: save it as a file and import it, or copy the file.

**What Ctrl+V pastes.**
- Objects copied in FluoForge (Ctrl+C) still paste as FluoForge objects.
- Whatever you copied last, in FluoForge or elsewhere, is what Ctrl+V pastes.
- Plain text copied elsewhere does not replace FluoForge's copy.

### Converting microscope files

FluoForge comes with a Fiji macro, `tools/Export_for_FluoForge.ijm`; the error shown when you import a CZI, LIF or ND2 file links to it.

1. In Fiji, choose *Plugins ▸ Macros ▸ Run...* and pick the macro.
2. Choose a folder of microscope files, then a folder for the results.

**What it does.**
- It converts every file Bio-Formats can read to OME-TIFF, one file per image (series).
- It keeps the channels, Z slices, time frames, pixel size and channel names.
- Files that already exist are skipped.
- Bio-Formats keeps the original metadata in the OME-TIFF, including the path of the source file.

**Without a window.** The macro can also run headless: `fiji --headless --run Export_for_FluoForge.ijm "input='/data/raw',output='/data/ome'"`.

BigTIFF files (the TIFF variant for files over 4 GB) cannot be imported yet.

### Vector panels: SVG, PDF, EPS, EMF and WMF

Real figures often mix micrographs with plots. Import a plot as **SVG**, **PDF**, **EPS**, **EMF** or **WMF** and it becomes a **vector panel**: it stays vector in SVG and PDF export, so its lines and text stay sharp at any size and can still be edited in Inkscape or Illustrator.

![A bar plot imported as SVG next to a micrograph, selected, with its Plot section in the Inspector](images/vector-panel.jpg)

- **Exporting the plot.**
  - **R:** `ggsave("plot.svg")` (svglite), `svg("plot.svg")` or `pdf("plot.pdf")`; the `devEMF` package (`emf("plot.emf")`) writes EMF.
  - **Python:** `plt.savefig("plot.svg")` or `"plot.pdf"`.
  - **GraphPad Prism:** *File ▸ Export*, then SVG, PDF, EPS, EMF or WMF.
- **Size.** The panel comes in at the size the plot has on paper (its SVG width and height), scaled down if it does not fit the page. Resize it like any panel; it is redrawn, never blurred.
- **What you can do with it.** Move, resize, rotate, crop (**Crop**, **Uncrop**), crop to a shape, give it a panel letter, copy and paste, and lock it. Channel, scale bar, inset and annotation tools are for images and do not apply to it. Save as template turns it into an empty frame.
- **Text.** The plot's text is set in the fonts FluoForge embeds, so the canvas, SVG, PDF and TIFF all look the same, and the PDF export checks every character can be drawn:
  - Arial, Helvetica, DejaVu Sans and other sans-serif fonts become Liberation Sans (the same widths as Arial).
  - Times and other serif fonts become Liberation Serif.
  - Courier and other monospaced fonts become Liberation Mono.

  A message names the fonts that were replaced. To keep a plot's own font exactly, have the plotting tool write its text as outlines (in matplotlib: `plt.rcParams["svg.fonttype"] = "path"`, the default).
- **Refused files.** These SVGs are not imported, and a message says why:
  - scripts or event handlers;
  - HTML content (`foreignObject`);
  - animation;
  - links to files outside it (an image or stylesheet it loads from elsewhere).

  Export the plot again as a plain SVG with its images embedded.
- **Saved with the project.** The SVG file is stored in the project once, like an image file.
- **Plot info.** Clicking a vector panel shows its **Plot** section in the Inspector. The **Plot info** button there, or right-click ▸ **Plot info…**, shows the same in a dialog. It lists:
  - the original file and its format (and, for a PDF, the page);
  - its size on paper and the plot's own size;
  - whether it is the original SVG or was converted from PDF, EPS, EMF or WMF;
  - the message shown when it was imported (fonts replaced, scaled to fit), and anything left out or drawn differently.

  The message is saved with the project, so it can be read again after reopening it (plots imported before 0.1.51 say it was not recorded).

**PDF pages.** A PDF is converted to SVG when it is imported, so a plot saved as PDF becomes a vector panel like an SVG one; nothing to export again. For a PDF of several pages, a dialog asks which page, and how to import it: **Vector** (the default) or **Image**.

- **What is kept.**
  - Lines (their width, dashes, caps and joins), fills, transparency and clipping.
  - Curves, linear and radial gradients, and repeating pattern fills (such as matplotlib's hatching).
  - Images inside the page: a heat map stays crisp, pixel for pixel.
  - Pages turned with *Rotate*.
- **Text.**
  - Text in Arial or Helvetica, Times or Courier stays text, in Liberation Sans, Serif or Mono, which have exactly the same character widths; each word stays where the PDF puts it.
  - Text in any other font the PDF carries (Symbol for Greek letters, DejaVu, Calibri…) is drawn with the outlines of that font's own characters. It looks exactly as in the PDF but is no longer editable text.
  - A font the PDF neither carries nor names as a standard one is set in Liberation, and the import message names it.
- **When the page cannot be kept exactly.** Some PDF features have no faithful vector equivalent in an SVG figure: blend modes, soft masks, mesh gradients, transfer functions, vertical text and text used as a clipping path. A page that uses any of them is not converted silently: a dialog lists what it uses and offers to import the page as an image instead (below).
- **Saved with the project.** The converted SVG is stored in the project, not the PDF; any FluoForge version from 0.1.39 opens it. The panel is named by the file (and page), and remembers where it came from.

**PDF pages as images (a fallback).** Choose **Image** in the dialog, or accept the offer above, and the page is **rasterised** at the document's dpi, at its size on paper. The result is an ordinary image panel, not a vector one, and is clearly labelled:
- its name says "rasterised at 300 dpi" (in the Layers panel and the options bar);
- a message says so when it is imported;
- **Check figure** lists it.

Pages larger than 10 000 × 10 000 pixels at the document dpi are refused. Password-protected PDFs must be saved without a password first.

**EPS.** An EPS file (`.eps`, `.epsf`, `.epsi`) is a small program in the PostScript language; FluoForge runs it with its own PostScript reader and turns what it draws into a vector panel. R (`postscript()`, `cairo_ps()`), GraphPad Prism, matplotlib, gnuplot and most plotting tools write EPS that it reads.

- **What is kept.**
  - Lines (width, dashes, caps, joins), fills, clipping, curves and arcs.
  - Every colour space plotting tools use: grey, RGB, CMYK, indexed and spot colours.
  - Images inside the file, kept pixel for pixel (JPEG as it is).
  - Linear and radial shadings, and repeating pattern fills (such as matplotlib's hatching).
  - The file's bounding box, as the panel's size on paper.
- **Text.**
  - Text in the standard fonts (Helvetica, Arial, Times, Courier and their look-alikes) stays text, set in the Liberation face with the same widths, each word where the program puts it. Centred and right-aligned labels stay in place.
  - Text in fonts the file carries (Type 1, Type 3, TrueType) is drawn with that font's own outlines, so it looks exactly as in the file.
  - Symbol-font Greek becomes real Greek letters.
- **When a file cannot be kept exactly.** Mesh shadings, composite (CID) fonts, outlines of strokes (`strokepath`) and PostScript the reader does not know are listed in a dialog before anything is added. Choose **Import anyway** (what was drawn up to there is kept, and the message says what is missing), or cancel and export the plot as SVG or PDF instead.

**EMF and WMF.** Windows metafiles (`.emf`, `.wmf`, and their compressed `.emz`, `.wmz`), as GraphPad Prism, Office and R's `devEMF` write them, are converted to SVG when imported and become vector panels too.

- **What is kept.**
  - Lines (width, dashes, caps, joins) and fills (solid and hatched).
  - Polygons, rectangles, ellipses, arcs and pies, and curves.
  - Clipping and transforms.
  - Bitmaps inside the file, kept pixel for pixel.
  - EMF+ drawing (the GDI+ part of modern EMF files, which `devEMF` uses by default).
- **Text.** Text stays text, each word where the file puts it. Arial, Times New Roman and Courier New are set in the Liberation face with the same widths; other fonts are named in the import message. Greek letters in the Symbol font become real Greek characters.
- **When a file cannot be kept exactly.** A file may use colour-combining drawing modes, bitmap pattern fills, compressed or palette bitmaps, or other rare features. It is not imported silently: a dialog lists what it uses. Choose **Import anyway** (those parts are missing or drawn differently, and the message says which), or cancel and export the plot as SVG or PDF instead.
- **Size.** An EMF comes in at its size on paper; a WMF at the size its header gives. A WMF without that header has no size on paper: it is sized at 96 units per inch, and the message says so.

### Replacing an image

Select an image and click **Replace image…** in the options bar, or drop an image file onto the image.

**What it asks.** A file dropped on an image first asks "Replace *cells.tif* with *new.tif*?":
- **Replace** (Enter);
- **Add as a new image**: the file is imported as another image, and the panel is left as it is;
- **Cancel** (Esc).

**Replace image…** does not ask, and neither does a file dropped on an empty frame of a template.

**What stays.** The panel keeps its place and size on the page, its letter, its labels, its grid cell, its scale bar and its insets; only the image changes.
- **Crop:** the new file is cropped from its centre to fill the same frame. Crop it again if you need another part.
- **Insets:** their outlines stay where they are on the page, and the insets show the new image there.
- **Scale bars:** they are recalibrated to the new file's pixel size. If the new file has no pixel size, you are told that the scale bar no longer matches.
- **Quick figure:** replacing one panel replaces its whole row. Each panel shows its channel of the new file, and each merge of some of the channels shows the same channels of the new file (those of the same names, otherwise the same numbers).
- **Channel settings:** when channels of the new file have the same names as the old ones, a dialog offers to keep their settings (LUT, display range, gamma, invert, despeckle, on/off) or to use the new file's own.

Dropping several files at once, or dropping a file on the page outside any image, imports them as usual. Undo brings the old image back.

## 5. Channels, contrast and calibration

Select an image to show its channels in the **Channels** panel. Each channel has its own controls, numbered here:

![One channel's controls, numbered: 1 on/off; 2 colour (LUT); 3 calibration bar; 4 histogram with the min and max sliders; 5 min and max values; 6 Auto, Full range and Reset to file; 7 gamma; 8 invert; 9 despeckle](images/channel-row.png)

1. **Checkbox**: shows or hides the channel. Single-channel panels are made by duplicating an image and leaving one channel on (or, more simply, by a [quick figure](#7-quick-figure-split-channel-montage)).
2. **Colour (LUT)**: the button shows the channel's colour table as a gradient. Click it (or press Enter) to choose another; channels are added together, as in an ImageJ composite. The LUTs are grouped as:
   - **Colour-blind safe**: viridis, cividis, magma and inferno, readable by everyone and in greyscale print;
   - **Classic**: grey, red, green, blue, cyan, magenta, yellow and orange;
   - **Intensity**: Fire and inverted grey;
   - **From file**: shown when the image file carries an ImageJ LUT that matches none of these. Its exact table is kept in the project, and it stays available after you try another LUT.

   Use the arrow keys to move, Enter to choose and Escape to close.
3. **▮ (calibration bar)**: adds a calibration bar for this channel next to the image (see [Calibration bar](#calibration-bar)).
4. **min / max sliders**: the display range (as in ImageJ's *Brightness & Contrast*). Values below *min* are black; values at or above *max* are full colour.
   - Behind the two sliders is the **histogram** of the plane on screen (the current Z slice or projection), on a log scale so a few bright pixels still show. The shaded part is the display range.
   - The sliders cover the range of the data: 0 to 255 for 8-bit images; for 16-bit files, the bits the data actually uses, so a 12-bit camera image gets 0 to 4095.
5. **min / max values**: type a number and press Enter. You can type any value the file can hold.
6. **Auto, Full range, Reset to file**. Each of the three buttons is one undo step and applies to every selected image, each using its own pixels.
   - **Auto** sets *min* and *max* as ImageJ's *Auto* button and *Enhance Contrast* (saturated 0.35 %) do: 0.175 % of the pixels become black and 0.175 % full colour, so a few hot pixels do not squash the image. It gives the same values as ImageJ.
   - **Full range** shows the whole range of the data type, for example 0 to 4095 for 12-bit data.
   - **Reset to file** goes back to the range stored in the file (ImageJ's display range), or the one FluoForge chose on import when the file has none.
7. **gamma** (0.1 to 5, default 1): bends the display between *min* and *max*. Above 1 the dim parts get darker, below 1 they get brighter. Like *min* and *max*, it only changes how the channel is shown, never the data; report it in your figure legend when it is not 1.
8. **invert**: shows the channel inverted, bright as dark (like *Invert LUT* in Fiji).
9. **despeckle (ImageJ)**: shows and exports the channel through ImageJ's *Process ▸ Noise ▸ Despeckle*.
   - **The filter:** a median of each pixel and its 8 neighbours (3 × 3), with the pixels past the edge taken from the nearest edge pixel. It removes isolated bright or dark pixels, such as camera hot pixels and shot noise.
   - **The same as ImageJ:** the same image gives the same pixels as in ImageJ, for 32-bit images too, NaN pixels included.
   - **A display setting:** like the settings above, it is applied to a copy, and the raw data stay as read from the file. Turn it off at any time, also after saving and reopening, and the raw pixels come back exactly.
   - **Undo:** each change is one undo step.

The recording shows a channel turned off and on, a new colour, a narrower display range and **Auto**:

![Recording: a channel turned off and on; Marker 2's LUT changed from green to magenta in the LUT menu; its max slider dragged down to brighten it; Auto on Marker 1](images/channels-adjust.gif)

**Despeckle, more.**
- **Every channel at once:** **Despeckle all channels (ImageJ)**, below the channels, turns it on or off for every channel of the selected images; it shows a dash when only some are on.
- **Linked panels:** in a quick figure or a series montage, it reaches the same channel on every panel.
- **When it applies:** to the plane shown, after a Z projection.
- **What it removes:** thin structures one pixel wide go too, and the corners of small spots are rounded, as in ImageJ. Use it on images whose detail is larger than that.
- **Say it in the legend:** it changes the pixels of the figure, so it is listed in **Image info** and in the **Figure report** (and its Methods paragraph).
- **What still uses the raw data:** the histogram, **Auto** and **Full range**.

**Editing several images at once.** With several images selected, the panel edits all of them: a change to channel 2's colour, for example, is applied to channel 2 of every selected image. Only the setting you change is copied; the other settings stay as they were. Use this to give every panel of a figure the same display range, which keeps intensities comparable between conditions.

### Calibration

Below the channels:

- **Pixel size (µm/px)**: read from the TIFF when available. Type a value to calibrate an image that has none; scale bars need it.
- **Z step (µm)** (Z stacks) and **Frame interval (s)** (time series): read from the file (ImageJ `spacing` and `finterval`, OME `PhysicalSizeZ` and `TimeIncrement`).
  - Type a value when the file has none or is wrong; the Z and time labels follow it.
  - Leave the field empty to go back to the file's value.
  - A value typed on one panel of a quick figure or series montage applies to all its panels.
- **Warnings**: when the pixel size, Z step or frame interval in use is not the one stored in the file, a warning under the field says so and gives the file's value ("Differs from the file: the file says 0.25 s."). **Use file value** puts the file's value back. With several images selected, the warning says how many differ.
- **Image info**: opens a dialog with what FluoForge found in the selected image's file. Right-click an image (an inset or a quick-figure panel too) ▸ **Image info…** opens it as well. Press Escape or **Close** to close it. It lists:
  - the format, dimensions, bit depth, Z slices and time frames;
  - the channels: colour, display range and where that range came from;
  - the Z step, frame interval and pixel size, and where each came from (the file or typed by hand). They are shown to 6 significant digits (0.120368 µm/px); the fields, the saved project and the figure report keep the value as read or typed.
  - whether despeckle is on, and for which channels;
  - the memory the image uses now;
  - the raw ImageJ header;
  - for a PDF page imported as an image: which page it came from, that it was rasterised and at what resolution, and the message shown at import.

  ![The Image info dialog of the built-in sample image: file, format, dimensions, bit depth, channels, pixel size and where it came from, memory, the channel table and the raw ImageJ header](images/image-info.png)
- **Preserve transparency (alpha)**: only for PNGs with transparent areas.
- **Brightness / Contrast**: a tone curve applied to the whole composite. **Reset** sets both to 0.

### Calibration bar

The ▮ button on a channel adds a bar showing that channel's colour table from its *min* (bottom) to its *max* (top), with the two values as labels.
- **Linked to the channel:** change the range, the LUT, the gamma or invert, and the bar follows.
- **An object like any other:** move and resize it; it is saved with the project.
- **In exports:** the frame and labels are vectors, and the gradient is a small image.

Add one whenever the colours stand for intensities (viridis, Fire…), so readers can read the values.

### Copying display settings

To give other images exactly the look of one image:

1. Select that image and choose **Display ▸ Copy display** in the options bar. **Image ▸ Copy display settings**, or right-click ▸ **Copy display settings**, do the same.
2. Select the other images and choose **Display ▸ Paste display** (or right-click → **Paste display settings**).

**What is copied.**
- Each channel gets the copied LUT, *min*, *max*, gamma, invert, despeckle and on/off, matched by number: channel 1 to channel 1, and so on.
- Brightness and contrast are copied too; channel names are not.
- When the images have different numbers of channels, the extra channels are left as they were.

A paste is one undo step. With the keyboard, select an image and press the Menu key or Shift+F10 to open the same menu.

### Comparison groups

When images must be compared (control versus treated, for example), their display has to stay the same.

1. Select the images.
2. Choose **Display ▸ Link** in the options bar (or **Image ▸ Link for comparison**).

They become a *comparison group* and take the range (*min*, *max*), LUT and gamma of the first image, channel by number.

**Linked settings.**
- **What follows:** changing the range, LUT or gamma on any image of the group changes it on all of them, as one undo step. That covers the sliders, typed values, the LUT, gamma, **Auto**, **Full range** and **Reset to file**.
- **What stays per image:** on/off, invert, channel names, brightness and contrast.
- **Where it shows:** the Channels panel names the group above the channels, and the Layers panel shows a chain icon on each of its images.

**When a group differs.** A paste of display settings onto one image of a group is not passed on, so the group can end up with different settings.
- Its images then show a ⚠ badge in the Layers panel, and the Channels panel says which channels differ.
- Click the badge, or **Match group to this image**, to give the whole group that image's settings again.

**Unlinking.** **Unlink** takes the selected images out of their group; a group left with one image ends. Groups are saved with the project. Before you click, the tooltips of **Link** and **Unlink** say what they will do: which images join or leave which group, whose settings they take, and which images stay linked.

**Seeing which images are linked.** When you select an image that is linked to others, every image of its group gets an amber dashed outline and a small chain badge in its top-right corner; hover over a badge to see the group's name. The [workspace picture](#3-the-workspace) shows them on a quick figure.
- **What counts as a group:** comparison groups, quick figures and series montages (views of one image), and insets (a source image and its insets).
- **In the Layers panel:** the group is named on each image's chain icon.
- **On screen only:** the outlines and badges are never part of the figure or of an export.

**Several groups at once.** When the selection reaches two or more groups (two images from two different groups, for example), each group gets its own colour, for its outlines and the ring of its badges.
- **The colours:** amber, green, pink, then vermilion. They are chosen to stay apart with colour-blindness, and apart from the selection's blue.
- **The number:** each badge also shows its group's number (1, 2…), so colour is never the only cue. Its tooltip says "group 2, outlined in green", and the Layers panel shows the same number in the same colour after the group's chain icon.
- **An image in two groups** (in a comparison group and with insets, for example) gets two badges side by side and two outlines, one inside the other.
- **Stable colours:** a group keeps its colour while it stays shown, whatever order you select images in. One group alone looks as before: amber, without a number.

## 6. Z stacks and time series

TIFFs saved by ImageJ/Fiji as hyperstacks, and OME-TIFFs, open with their real channels: a stack with 4 channels and 5 Z slices shows 4 channels, not 20. When every slice of a channel has the same label in an ImageJ hyperstack, that label becomes the channel name. TIFFs without an ImageJ header or OME-XML still open with one channel per page.

The Channels panel then shows the stack size and a **Z display** choice:

![The stack section of the Channels panel: 4 channels × 38 Z slices with the Z step, Z display set to Single slice, the slice slider, and the Add 3D view and Add orthogonal views buttons](images/zstack-controls.png)

- **Maximum intensity projection** (default): each pixel shows its brightest value across the slices.
- **Mean intensity projection**: the average across the slices.
- **Single slice**: one optical section, chosen with the **slice** slider or by typing its number.

![Recording: Z display changed from maximum projection to Single slice; the slice slider dragged through the stack; then Mean intensity projection](images/zstack.gif)

Colours, display ranges and channel toggles apply to whichever plane is shown. Each image (and each inset) keeps its own Z display. The choice is listed in the History panel, saved with the project and used when exporting.

**Time series** get a **frame** slider:

![Recording: the frame slider of a 121-frame time-lapse dragged from the first frame to the last; the image follows](images/timelapse.gif)

**Large stacks and memory.** A Z stack or time series does not decode all its planes when it opens.
- **What is decoded:** only the planes it shows (every slice of the frame shown for a projection, or one slice), read from the file when needed.
- **The cache:** decoded planes are kept in a cache of 256 MB, or one frame of every channel if that is larger. The projections of the last few frames of each channel are kept too, so going back and forth between nearby frames is quick.
- **Frames no longer kept:** they are decoded again from the file when shown, which takes a moment for a large stack; the pixels are always the same.
- **The memory warning at import:** it counts what the stack can keep decoded (at most the cache, or one frame if larger), not the whole stack, so a long time series does not need memory for every frame.

**Seeing the memory used.** The menu bar shows, next to the save state, the memory the figure's images use (**Images: …**; point at it for the details): decoded planes, projections, 3D views and the previews drawn on the canvas. Each is counted once when panels share them. **Image info** shows one image's use, and for a stack how many pages of its file are decoded now.

### 3D view of a Z stack

Select a Z stack and click **Add 3D view** (Channels panel, under the Z display). A new panel appears to the right of the stack, showing the whole stack in 3D in a black frame.
- **Its first view:** turned 30° and tilted 20°, so that its depth shows, and zoomed so that all of it fits.
- **The same file:** it is a view of the stack's file, stored once in the project.
- **Linked:** it is in a comparison group with the stack panel, so their ranges, LUTs and gamma stay the same.

Adding it is one undo step.

**Turning, zooming and panning.** Click the cube badge in the panel's top-left corner, or **Turn, zoom and pan** in the 3D view section. The badge also selects the view, so the Channels panel shows its channels.
- **What you see:** a live viewer covers the panel, outlined, with a toolbar above it. Until you move the view, you see the panel's own picture, so entering never changes how it looks.
- **What the mouse does:** it now moves the stack inside its frame, as in a 3D program, and nothing else on the page.

![Recording: Turn, zoom and pan; the stack is dragged to turn it, the wheel zooms in, Front shows the maximum projection, Reset and Done keep the view](images/view3d.gif)

- **drag**: turn it freely in any direction (the point under the pointer follows it);
- **mouse wheel** or trackpad **pinch**: zoom in or out about the pointer;
- **right-drag**, middle-drag or **Shift+drag**: pan;
- **keys**: arrows turn by 5°, Shift+arrows pan, **+** and **−** zoom, **Home** goes back to where you started;
- **toolbar**: **Reset** (turned 30°, tilted 20°, all of it fitted), **Front** (looking along Z: the maximum projection), **Top**, **Side** and **Done**.

**Esc**, **Enter**, **Done** or a click outside the panel keeps the view, as one undo step.

**While you navigate.**
- **The page:** the panel and the page do not move or zoom, and shortcuts such as Delete do nothing to the figure.
- **The Channels panel stays usable.** The viewer follows at once every change of display range (fields, sliders, **Auto**, **Full range**, **Reset to file**), colour, gamma, invert or channel shown, and the fields of its 3D view section. Each change is an undo step as usual.
- **The frame:** the panel's frame stays the same; only what is inside it changes.

**The viewer** uses the graphics card (WebGL2, built into current browsers) and redraws as you move. When it cannot keep up, it draws more coarsely while you move and sharp again when you stop.
- **Very large stacks** (more than about 512 MB for all channels) use a smaller copy, for the viewer only. It first groups up to 8 slices into one, keeping every pixel across, and only beyond that reduces the pixels too (2 × 2 or more).
- **Maximum intensity views** of such a copy keep every pixel's brightest slice in each group, so the view keeps its brightness. Seen from the front it is exact; turned, it can be a little brighter than the exact render (about 15 to 20 % on a 900 × 900 × 316 stack).
- **Blending views** average the slices of a group.

When you finish, the panel shows the viewer's picture at once, then the exact render described below, which replaces it a moment later.

**Without a graphics card.** On a computer without one (a virtual machine, a remote desktop), or in a browser with WebGL turned off, the processor draws the viewer instead, and a message says so the first time. Everything works the same way, only coarser:
- it uses a copy of the stack reduced to at most 256 pixels across (for the viewer only, in the same way);
- it draws a smaller picture while you move, so it keeps up (roughly 10 to 15 pictures a second);
- it draws a sharp one when you stop, up to 1024 pixels across.

The panel and every export are not affected: they always use the exact render. If the graphics card is there but the browser does not use it, turning on its hardware acceleration gives the faster viewer (in Chrome: Settings ▸ System ▸ "Use graphics acceleration when available").

When a 3D view is selected, the **3D view** section of the Channels panel sets:

![The 3D view section: depth to scale, Rendering, Turn, zoom and pan, Turn, Tilt, Roll and Zoom, the view buttons, Width and Height, and the Helpers](images/view3d-section.png)

- **Rendering**:
  - **Maximum intensity** shows the brightest value along each line of sight: a maximum projection seen from any side.
  - **Blending** composites the stack from front to back like semi-transparent sheets, so what is in front hides what is behind. A value's opacity follows its channel's display range: below *min* it is transparent, and at or above *max* one slice thickness of it has the **opacity** you set (50 % by default), whatever the angle. Changing a channel's range draws the view again.
- **Turn**, **Tilt** and **Roll** (degrees) and **Zoom** (%): the view as numbers, applied in that order.
  - **Turn** is about the vertical axis: positive brings the right side toward you.
  - **Tilt** is then about the horizontal axis: positive brings the top toward you.
  - **Roll** is then in the frame: positive turns the picture clockwise.
  - At 100 % zoom, one source pixel is one pixel of the view. Typing a value changes the view (one undo step), and the fields follow while you navigate.
- **Reset**, **Front**, **Top** and **Side**: the toolbar's views. **Fit** zooms so that the whole stack fits, centred, keeping the angles. A fitted view stays fitted when its Z step or pixel size changes.
- **Width** and **Height** (px): the frame's size, by default the stack's plane size. This is the view's size at full resolution in exports; the panel on the page grows or shrinks with it, around its centre.
- **opacity** for blending, and **time frame** for time series.
- **Helpers**, to make a still view easier to read. Each one is on or off on its own:
  - **Box**: a wireframe box around the stack, its 12 edges. White and 0.5 pt by default.
  - **Axes**: an X/Y/Z symbol in the bottom-left corner of the panel, showing where the stack's X (red), Y (green) and Z (blue, toward the last slice) point. Its size follows the panel, not the zoom. 1 pt by default.
  - **Floor grid**: a grid on the stack's bottom face (X by Z), the face you look down on in the **Top** view. Grey and 0.25 pt by default.
    - **Every µm** sets the spacing. Left empty it is automatic: 1, 2 or 5 × 10ⁿ µm, at most 10 squares along the longer side.
    - The line under it says the spacing in use.
    - Without a pixel size and Z step, the grid is automatic, in pixels.
    - A spacing that would draw more than 200 squares is replaced by the automatic one, and the line says so.

  **How the helpers behave.**
  - **Defaults:** a new 3D view shows the box and the axes; 3D views made before version 0.1.94 open without helpers.
  - **Widths:** in points on the page, whatever the panel's size. A helper turned off greys out its own fields.
  - **Following the view:** they follow every turn, zoom and pan exactly, also while you turn the view.
  - **In exports:** they are drawn over the view, never in its pixels, and exported as vector lines in SVG and PDF (TIFF and PNG show them too).
  - **Undo:** changing them is one undo step and does not draw the view again.

**Depth to scale.** The slices are drawn *Z step ÷ pixel size* pixels apart, from the Z step and pixel size the panel uses (from the file, or typed in the Channels panel). So depth, width and height are on the same scale, and the section says how many pixels per slice.
- If either value is missing, the slices are drawn 1 px apart, the section says the depth is not to scale, and the figure check warns.
- Each panel keeps its own Z step, so type it on the 3D view itself.

**Scale bars** on a 3D view follow its zoom. The view is an orthographic projection (no perspective), so a scale bar holds for lengths parallel to the view. On a view seen at an angle, lengths at a slant and depths look shorter, and the figure check notes it when such a view has a scale bar. The Front, Top and Side views have none of that.

**How the page and exports are drawn.** The panel and every export use the exact render.
- **Where it comes from:** it is computed in your browser, on the processor, from the stack's raw planes at full resolution, never from the screen or the viewer. So the same settings give the same pixels on every computer.
- **How it samples:** each line of sight is sampled where it crosses the planes of voxels it runs across most (the slices, when seen mostly face-on), with bilinear interpolation in each plane. Seen from the front at 100 %, this is exactly the maximum projection.
- **How long it takes:** a large stack takes a few seconds. For a 1024 × 1024 view of one channel of 1024 × 1024 pixels and 60 slices, on one processor core of a recent laptop, it takes about:
  - 1.5 s from the front;
  - 3 s turned 30°;
  - 5 to 6 s from the side or the top.
- **Several channels:** they are computed side by side in up to 4 background workers.

**More about 3D views.**
- **In reports:** the figure report and **Image info** say which panels are 3D views and how: rendering, turn, tilt, roll, zoom, pan, size, opacity, slices, Z step, pixel size and whether the depth is to scale.
- **Two sides:** **Duplicate** gives a second 3D view to turn apart, for example to show two sides.
- **Made from the stack panel:** a series montage, **Replace image…** and another 3D view are made from the stack panel, not from a 3D view.
- **No inset:** an inset of a 3D view is not available. Zoom into the view, or into a duplicate of it.

### Orthogonal views of a Z stack

Select a Z stack and click **Add orthogonal views** (Channels panel, under the Z display, next to **Add 3D view**; also in the command palette). A new panel appears to the right of the stack, as in Fiji's Orthogonal Views:

- **XY** (top left): the slice Z;
- **XZ** (below it): row Y of every slice, the depth going down;
- **YZ** (on its right): column X of every slice, the depth going right.

![Recording: Explore on an orthogonal views panel; dragging in XY moves the crosshair and the XZ and YZ views follow; the wheel changes the slice; Done keeps the position](images/ortho.gif)

**What the panel shows.**
- **Depth to scale:** each slice is *Z step ÷ pixel size* pixels deep (for a stack of 0.3 µm slices at 0.295 µm/px, about 1 px), so a cell looks as round from the side as from above.
- **The gap and corner:** the views are separated by a gap (10 px of the stack by default), and the corner bottom right is empty. Both are black unless you choose another **Gap and corner colour**.
- **Exact pixels:** every pixel is one voxel of the raw stack, never interpolated.
- **Linked:** like a 3D view, the panel is a view of the same file and is linked to the stack panel, so their ranges, LUTs and gamma stay the same.
- **Where it starts:** at the middle of the stack (or at the slice the stack panel shows). Adding it is one undo step.

A **crosshair** shows where the views cut the stack: a vertical line at X through XY and XZ, a horizontal line at Y through XY and YZ, and the slice Z marked across XZ and YZ. It is drawn as lines over the pixels, never in them: SVG and PDF exports have it as vector lines, its width in points on the page whatever the panel's size.

**Exploring.** Click the crosshair badge in the panel's top-left corner, or **Explore** in the Orthogonal views section. The panel is outlined, with **Fit** and **Done** above it, and the mouse and keys now act on the views only:

| Do | To |
|---|---|
| Drag in XY | move X and Y (the crosshair follows the pointer) |
| Drag in XZ / in YZ | move X and Z / Y and Z |
| Wheel, PageUp / PageDown, or , and . | change the slice (Shift: 10 at a time) |
| Arrow keys | move X and Y by one pixel (Shift: 10) |
| Ctrl+wheel, + and − | zoom the three views together, about the pointer |
| Space+drag, middle-drag or right-drag | pan |
| 0 or Home, or **Fit** | the whole stack again |
| Esc, Enter, **Done** or a click outside the panel | finish |

**While exploring.**
- **Undo:** the whole visit is one undo step.
- **The page:** the panel and the page do not move, and shortcuts such as Delete do nothing to the figure.
- **The Channels panel stays usable:** ranges, colours, channels shown and the section's fields.
- **Speed:** the crosshair moves at once; the views follow as fast as they can be cut from the stack. On a large stack this takes a moment. On a 900 × 900 px, 4-channel, 316-slice stack (2 GB), moving Z or Y takes about 6 or 18 ms a channel, and moving X about 50–75 ms a channel (YZ reads one value from every row of every slice), plus drawing the panel.

Zoomed in, each view shows a part of its plane, each pixel of the stack covering several pixels of the view (still never interpolated). A scale bar on the panel follows the zoom.

When the panel is selected, the **Orthogonal views** section of the Channels panel sets:

![The Orthogonal views section: the position read-out, Explore, X px, Y px, Z slice, Thickness, Gap px, Zoom %, Crosshair, its width and colour, and the gap and corner colour](images/ortho-section.png)

- **X px**, **Y px** (from 0, from the left and the top) and **Z slice** (from 1), by number;
- **Thickness**: 1 shows one plane; more shows, in XZ and YZ, the maximum intensity over that many rows or columns centred on Y and X (XY stays the one slice);
- **Gap px** between the views (0 to 500). The panel grows or shrinks with the views (as when a new Z step changes their depth). Its top-left corner stays in place, also after Undo, Redo, reopening or a paste;
- **Zoom %** (100 is the whole stack) and **Fit**;
- **Crosshair** on or off, its **Width pt** and its colour;
- **Gap and corner colour**: one colour for the gap between the views and the empty corner (black by default; white suits a white page).
  - Like the crosshair, it is drawn over the panel, not in its pixels, so the views stay exact.
  - SVG and PDF exports have the gap and corner as vector shapes in that colour, and TIFF and PNG show it.
  - Projects saved before version 0.1.90 open with black.
- **Transparent gap and corner**: nothing is drawn over the gap and the corner, and the panel is see-through there, so the page or whatever is behind the panel shows.
  - The colour field and its palette are greyed out while it is ticked; the colour is kept for when you untick it.
  - SVG and PDF exports embed the views as a picture that is transparent there. TIFF and PNG show the page there, or keep it transparent when exported with a transparent background.
  - The views' pixels are unchanged.
  - Versions 0.1.90 and 0.1.91 open such a project with the gap and corner in their colour.
- the **time frame**, for a time series.

**After exploring.**
- **Undo:** each change is one undo step.
- **An ordinary panel:** outside exploring, move it, resize it, crop it, add scale bars, letters and panel labels.
- **Always from the raw planes:** its views are cut again from the raw planes for every preview and export, at full resolution.
- **In reports:** the figure report and **Image info** list X, Y and Z (in pixels and µm), the side views' thickness, the zoom and whether the depth is to scale.
- **Made from the stack panel:** a series montage, **Replace image…**, an inset and orthogonal views of the panel are made from the stack panel instead.

### Series montage (a strip or grid of slices or frames)

**Image ▸ Series montage…** (or the third figure command on the tool rail) turns the selected Z stack or time series into a strip or grid of panels, one per chosen slice or frame.

![The Series montage dialog for a 121-frame time-lapse: Time frames, Range and step, First 1, Last 121, Step 16, Layout Grid with 4 columns, Gap 1 mm, Labels, and the summary "8 panels (4 × 2): frames 1, 17, 33 … 113"](images/series-dialog.png)

The dialog asks for:

- **Series**: **Time frames** or **Z slices** (only those the file has; time first).
- **Show**: **Range and step**, or **Specific frames** (or **Specific slices**) to type the planes you want.
- **First**, **Last** and **Step** (range and step): the planes shown, counted from 1 as in the sliders.
  - Step 1 shows every plane in the range; the last plane is shown when the step lands on it.
  - By default the step shows the whole series in about eight panels.
  - A line under the fields says how many panels this makes and which planes.
  - A range outside the series, or more than 100 panels, is refused with a message.
- **Planes** (specific frames or slices): the planes to show, typed as numbers and ranges: `1, 2, 5, 10` or `1, 5, 12-20`.
  - Commas, semicolons or spaces separate them.
  - The panels follow the order you type; `20-15` counts down, and a plane may come more than once.
  - The field starts with the range's planes, to edit.
  - A plane outside the series, text that is not a number, an empty list or more than 100 panels is refused with a message.
- **Layout**: **Strip (one row)**, or **Grid** with a number of **Columns** (filled row by row).
- **Gap (mm)**: the space between panels (1 mm by default).
- **Labels**: each panel gets a label linked to it (see [Annotations](#15-annotations-arrows-markers-rois-linked-labels)), in its top-right corner (time) or bottom-left corner (Z). The labels share one size, smaller when the panels are narrow.
  - **Time:** "t = 1:30 min", from the frame interval in the file or typed in the Channels panel; "t 6/40" without one.
  - **Depth:** "z = 3.5 µm" from the first slice; "z 8/25" without a Z step.

![A series montage of the time-lapse: a 4 × 2 grid of frames, each labelled with its time from t = 0 s to t = 28.09 s](images/series-montage.jpg)

**Placement.** The image becomes the first panel. The montage keeps the image's place and size, scaled down when needed so it fits in the page with the same margin on the right and below as on the left.

**Linked panels.** The panels are views of the same image, stored once in the project, and are linked.
- **Shared by every panel:** a crop, **Uncrop**, a channel's range, LUT, gamma, invert or on/off, and brightness and contrast.
- **Per panel:** each panel keeps its own plane along the series, and its label follows. Choosing a new frame on one panel of a time series (or a slice in a Z series) changes that panel only.
- **The other axis is shared:** choosing the Z display (or a slice) on one panel of a time series shows it on all of them, and choosing a frame on one panel of a Z series does too.
- **Single slices:** a Z series shows single slices, not projections.

**More about montages.**
- **Undo:** the whole montage is one History step.
- **Replacing the image:** **Replace image…** on a panel keeps each panel's plane (the last plane when the new file has fewer).
- **Templates:** **Save as template** keeps each panel's place in the series.
- **Copies:** copying and pasting panels makes a separate montage.
- **Images not used:** an image that is rotated, inside a group, cropped to a shape, or already part of a quick figure or series.

---

# Part III: Layout

## 7. Quick figure (split-channel montage)

The usual fluorescence figure shows each channel alone next to the merge, one row per condition. **Quick figure** makes it in one step, from the images themselves:
1. Select one or more images.
2. Choose **Image ▸ Quick figure…** (or the second figure command on the tool rail).

Each image becomes a row: one panel per channel, then one panel per merge (the first merge is the image itself), with column headers above the first row. The recording in [Your first figure](#2-your-first-figure-in-ten-minutes) shows it.

![The Quick figure dialog: the channels to show, Merge 1 of all four channels with Add merge, Channel panels in colour, Merges after, Gap 1 mm, Create](images/quick-figure-dialog.png)

- **Channels**: which channels get a panel of their own (by default, the ones shown).
- **Merges**: each merge is a panel showing the channels ticked on its line; by default there is one merge, of all the channels.
  - **Add merge** adds another, with all channels ticked: untick the ones it leaves out. **Remove** takes one away.
  - For example, from a 4-channel image, keep the four channel panels and make two merges, C1 + C2 and C1 + C3 + C4.
  - A merge needs at least two channels, and two merges cannot have the same channels.
  - You can also remove every merge and keep only the channel panels.
  - The name of each merge is shown as you tick.
- **Channel panels**: in colour, or in grey (the merges keep the colours, and the headers name each colour).
- **Merges** (the menu): after the channel panels, or before them.
- **Gap (mm)**: the space between panels on the printed figure (1 mm by default).

**Headers.**
- **A channel's header** is its name, in its colour, when the name is 10 characters or fewer. A longer name (or none) gives **Ch1**, **Ch2**, **Ch3**… by the channel's number.
- **A merge's header** names its channels joined with " + ", each in its channel's colour (for example "DAPI + Ch2 + Actin").
- **One text size:** all the headers of one quick figure have the same size. It is the default size, made smaller until the longest header fits its panel, so a short name is no larger than a long one beside it (also when the row is cropped and laid out again). Quick figures made before version 0.1.87 keep their header sizes until the row is laid out again.
- **The colour:** the channel's own, as in channel labels, so a yellow channel's header is yellow. Only a colour that would not show on the white page (white or nearly white, such as Grays) is written in black.

The dialog's choices, merges included, are kept until the page is closed.

**The row.** It fits the page's width. The panels are views of the same image, stored once in the project, and stay linked:
- **Shared by the row:** a change to a channel's range, LUT, gamma or invert, or to the brightness and contrast, on any panel changes it on all of them (a grey panel stays grey).
- **Cropping:** cropping one panel (or **Uncrop**) crops the whole row, which is laid out again with the same gap.
- **Per panel:** turning channels on or off. A merge stores which channels it shows, as its panel's own channel settings, so it keeps them when the project is saved and reopened.
- **Headers:** they are ordinary text boxes.
- **Copies:** copying and pasting panels of a quick figure makes a separate one. The copies stay linked to each other, not to the panels they were copied from.
- **Images not used:** an image that is rotated, inside a group or cropped to a shape. Straighten or ungroup it first.

Panels of a Quick figure can go into a [grid](#8-laying-out-panels-with-the-grid-tool): in fill mode, cells of the same size give them the same crop, and cropping one still crops them all.

## 8. Laying out panels with the Grid tool

A **grid** holds a layout together: it stays on the page, so panels can be swapped, rows added and the whole figure resized to a journal column without arranging anything again.

1. Import each image once per panel you want (or use **Duplicate**, Ctrl+D, or a [quick figure](#7-quick-figure-split-channel-montage)), and set each copy's channels in the Channels panel.
2. Select the images in reading order (or select none to use every image), then choose **Arrange ▸ Grid…** (or the first figure command on the tool rail).
3. In the **Grid** panel, set the grid and click **Make grid**:
   - **Rows** and **Columns**. Left empty: up to 4 columns, and as many rows as the images need. Type only **Columns** to get as many rows as the images need (four images, 2 columns: 2 × 2), or only **Rows** for the columns. With both typed, the grid is that size, and the images that do not fit are left in place (a message says how many).
   - the **Width** of the whole grid in mm (empty: the size of the first image);
   - the **Gutter** between cells and the **Margin** around them, in mm;
   - whether to add **Column labels** above and **Row labels** on the left;
   - whether panels **Fit** their cell or **Fill** it.

![Recording: four scattered images selected with Ctrl+A; Grid…; only Columns 2 typed (Rows left empty) and Row labels; Make grid arranges them in 2 rows of 2 with column and row labels; a panel dragged onto another cell swaps the two](images/grid.gif)

The grid is drawn as dashed cells in the editor only; exports show its panels and labels, never the grid itself. Locked images, images in a group and images already in a grid stay where they are.

- **Swap panels**: drag a panel onto another cell; the two change places.
  - Onto an empty cell, the panel moves there.
  - Dropped outside the grid, it leaves the grid.
  - A free image dropped onto an empty cell joins the grid.
- **Select the grid**: click the blue **Grid** tab above its top-left corner.
  - It always selects the grid itself, even where panels, labels or text boxes lie on top of it.
  - With one of its panels or labels selected, **Select grid** in the Grid panel does the same from the keyboard.
  - The tab is shown in the editor only.
- **Move the grid**: drag its **Grid** tab (or a gutter or an empty cell); its panels and labels follow.
- **Resize to a width**: select the grid (or one of its panels) and type a **Width** in mm, for example 85 for one journal column, then **Apply width**; or drag the grid's left or right handle. The panels are rescaled; gutters, margins and label bands keep their size.
- **Rows and columns**: with a panel selected, **Row above**, **Row below**, **Column left**, **Column right**, **Delete row** and **Delete column** act on its row or column (with the grid itself selected: at the bottom or the right). Panels in a deleted row or column leave the grid and stay on the page.
- **Spans**: **Span right** and **Span down** let the selected panel's cell take the empty cell next to it; **Unspan** goes back to one cell.
- **Fit or fill**, per panel:
  - **Fit** shows the whole image as large as it fits, centred.
  - **Fill** covers the cell and crops the image around its crop centre. Back to fit, the crop comes back.
  - Cropping a panel with the Crop tool keeps it in its cell.
- **Labels** belong to the grid: they sit in the label bands (set their size in mm, 0 for none), move with it and come back to their band if dragged away. Edit their text like any text box. Removing the grid removes its labels.
- **Row labels turned 90°**: row labels read from bottom to top along their row, as is usual in figures; untick it for flat, right-aligned labels.
- **Labels one gutter from the panels**: it leaves a gutter between the label bands and the panels, so a label with a border or background does not touch the images. New grids have both; a grid made with FluoForge 0.1.26 or 0.1.27 keeps its layout until you tick them.
- **Remove grid (keep panels)** takes the grid and its labels away and leaves the panels where they are. Copying a grid copies its panels and labels too.

![The Grid panel for a grid that is selected: the grid's size, Select grid, gutter, margin, label bands, row labels turned 90°, width, the cell's fit or fill, the row and column buttons, spans and Remove grid](images/grid-panel.png)

### Panel letters

Select the panels (or a grid) and choose **Arrange ▸ Panel letters…**. They are lettered **A, B, C…** in reading order: page by page, row by row and left to right. Panels that overlap by at least half their height are one row, whether aligned at the top, centred or at the bottom. The **Panel letters** panel opens.

![The example figure lettered A to J: white bold letters in each panel's top-left corner](images/letters.jpg)

![The Panel letters panel: Letter selected panels, the case, bold, size, corner, placement, offset and colour of every letter, then Skip this panel, Own letter and Remove letters from selection](images/letters-panel.png)

- **Style, once per document**: upper or lower case, bold, size in pt, the corner (top left, top right, bottom left, bottom right), inside the panel or outside it (above or below), the offset in mm and the colour. Every letter follows it. By default: A, B, C in bold, 10 pt, white, 1 mm inside the top-left corner.
- **Linked to their panel**:
  - A letter stays on its panel's corner when the panel is moved, resized, cropped or laid out by a grid or a quick figure.
  - The letters renumber themselves when panels are reordered (dragged, swapped in a grid), added, pasted or deleted.
- **Per panel**: select it, then:
  - tick **Skip this panel**: no letter, and the next panels move up;
  - or type its **Own letter** (for example B′). It keeps its place in the order; empty it to go back to the automatic letter. Editing a letter on the canvas does the same.
- **Removing letters:** **Remove letters from selection** takes panels out of the lettering; deleting a letter does it for its panel.

Letters are ordinary text boxes, exported like any text; their font comes from the default text font, their size, weight and colour from the letter style.

## 9. Selecting, moving, aligning and locking

Use the **Select** tool (`V`).
- **Select:** click an object; Shift+click or drag a rectangle to select several.
- **Rectangles:** a rectangle selects every object it touches. Hold **Ctrl** (**Cmd** on a Mac) while dragging to select only the objects entirely inside it; the rectangle turns dashed while the key is held.

- **Move**: drag the object, or nudge it with the arrow keys (1 px; Shift+arrow moves 10 px).
- **Snapping**: while you drag, an object snaps to the edges and centre lines of the pages and of the other objects, and to the [guides](#rulers-and-guides).
  - A dashed pink line shows the edge it snapped to.
  - It also snaps to **equal spacing**: the same gap to its neighbour as two other objects of its row or column have, or centred between its two neighbours, with pink markers across the equal gaps.
  - These lines are on screen only and never exported.
  - Hold Alt to move freely. The **Snap** item in the View menu turns snapping on and off.
  - Which edges snap, the snap distance, snapping to guides and to equal spacing are set in [Preferences](#preferences).
- **Resize / rotate**: drag the handles. Hold Shift while rotating to snap to 45°. A line has a handle at each end instead (see [Shapes](#shapes)).
  - **Corner handles** resize in proportion, keeping the object's current shape. Hold Shift to resize freely.
  - **Side handles** (left, right, top, bottom) change only the width or only the height, from the opposite edge, which stays in place. They work both ways: drag out to enlarge, in to shrink.
  - **Images have no side handles**, so their pixels stay square and a scale bar on them stays true; resize them by a corner, and change their framing with the [Crop tool](#10-cropping-an-image). The same goes for calibration bars, and for a group or a selection that holds an image or a text.
- **Exact values**: type **X**, **Y**, **W**, **H** and the rotation **Angle** in the options bar. With **Ratio** ticked, the height follows the width. The two curved arrows rotate by a quarter turn.
- **Duplicate** (Ctrl+D), **Copy / Paste** (Ctrl+C / Ctrl+V, or **Copy** and **Paste** in the [right-click menu](#the-right-click-menu)), **Delete** (Delete or Backspace). Ctrl+V also pastes pictures and plots copied in other software (see [Pasting from other software](#pasting-from-other-software)).

With two or more objects selected, the options bar adds **Align** and **Group** (Ctrl+G; Ctrl+Shift+G ungroups). Align is a menu with left, centre, right, top, middle and bottom, and the two **Distribute** (horizontally or vertically). The same commands are in the **Arrange** menu:

![The options bar with two images selected: their combined position and size, Lock position, Align with its menu open, Group and Display](images/align-menu.png)

![Recording: a rectangle dragged around three panels selects them; Align ▸ Top lines up their tops; Align ▸ Distribute horizontally evens the gaps](images/align.gif)

**Flip horizontal and vertical**

The two mirror buttons next to the quarter-turn arrows in the options bar flip the selection: **Flip horizontal** mirrors it left to right, **Flip vertical** top to bottom. They are also in the **Arrange** menu, the [right-click menu](#the-right-click-menu) and the command palette (Ctrl+K). They have no shortcut.
- **One object** is mirrored in place, around its centre. A selection of several is mirrored around the selection's centre, so the objects also swap sides.
- **What is mirrored:** images, plots (SVG, PDF and the other vector panels), shapes, stamps, ROI outlines, paths, lines and groups. A line keeps its two end points, mirrored. A turned object turns the other way: 30° becomes −30°.
- **Texts are never mirrored**, nor scale bars and calibration bars, which hold text. Selected alone, they cannot be flipped: the commands are greyed out, and their tooltip says why. In a selection or a group, a text keeps reading left to right at its angle and only its place is mirrored, so a label stays next to what it labels. Layout grids, empty frames and inset outlines also only move.
- **What belongs to a flipped image follows it:**
  - its marks and ROIs are mirrored with it, so they stay on the same cells; an ROI's label still reads normally, next to its outline;
  - its inset outlines stay on the same pixels, and its insets flip in place, so they show their region the way the panel does; an inset drawn later on a flipped panel is flipped like it;
  - its scale bar, panel letter and labels keep their place on the panel (a scale bar in the bottom-right corner stays there);
  - in a layout grid, each panel is mirrored in its own cell.
- **Exports:** a flipped image is mirrored in SVG, PDF, TIFF and PNG, recomposited from its source at full resolution like any panel.
- **Undo** brings the selection back in one step. Flipping twice gives back exactly what you had. A locked object cannot be flipped.

**Locks**

- **Lock position** (options bar, or the crosshair icon in the Layers panel): the object cannot be moved, resized or rotated, but its channels, colours, text and style stay editable. Use it once the layout is final.
- **Layer lock** (padlock icon in the Layers panel): the object cannot be selected, edited or deleted at all.

Align, distribute and the grid leave locked objects where they are, and a selection containing a locked object cannot be dragged or grouped. Both locks are saved with the project and survive undo and redo.

**Editing several objects of one kind.** The Channels, Shape, Pen / Path, Inset outline, Text and Scale bar panels edit every selected object of their kind at once, and only the setting you change is copied.

### The right-click menu

Right-click an object to select it and open its menu; right-click an empty part of a page for the page's menu.

![The right-click menu of an image: Image info…, Copy and Paste display settings, Replace image…, Lock position, the stacking order with its shortcuts, Copy, Paste, Copy for other software… and Customise this menu…](images/context-menu.png)

**Using it.**
- **Keyboard:** select an object and press the **Menu** key or **Shift+F10**. The arrow keys, Home and End move in the menu, Enter runs an item and Escape closes it.
- **What it shows:** an item appears only where it applies, and greyed-out items are skipped. Items with a shortcut show it, as in the menu bar.

By default the menu offers:

- **Image info…** or **Plot info…** for one image or plot; **Modify points** for a path or line; **Adjust crop** for a cropped image;
- **Copy display settings** and **Paste display settings** for images;
- **Replace image…** (or **Fill frame…**) for one image or frame; **Lock position** (or **Unlock position**);
- **Bring forward**, **Send backward**, **Bring to front**, **Send to back** (an item is greyed out when nothing is in front of or behind the selection; the page always stays behind);
- **Flip horizontal** and **Flip vertical** (greyed out for a text, a scale bar or a calibration bar alone);
- **Group** (or **Ungroup** for a group) and **Crop to shape** for an image and a closed shape;
- **Fit page** and **Fit all**, in the empty page's menu (right-click a spot of the page with no object);
- **Copy** (for a selection) and **Paste**, also in the empty page's menu: they do what Ctrl+C and Ctrl+V do, for those who use the mouse only (see below);
- **Copy for other software…**, always last;
- **Customise this menu…**, which opens [Preferences](#preferences) at the menu's items.

**Customising it.** In **Preferences ▸ Context menu** you can add these items and remove any of the default ones:
- **Crop**, **Uncrop** and **Draw an inset**;
- **Link** and **Unlink**;
- **Lock**: the object can no longer be selected; unlock it in the Layers panel;
- **Duplicate** and **Delete**;
- **Zoom to selection** and **Remove shape crop**.

The menu's items are kept in this browser, for every project, not in the project; **Reset to default** gives the default menu back. Each item does what its button or shortcut does, and an item that changes the figure is one undo step.

**Copy and Paste from the menu.** **Copy** copies the selection as Ctrl+C does, to paste in this figure or another one opened later in the same tab. **Paste** pastes it as one undo step:
- right-clicked, the copy is centred on the point you clicked: on an empty part of a page (any page) or on an object;
- from the keyboard (Menu key or Shift+F10), it lands where Ctrl+V puts it, a little offset from the originals.

**Pasting from other applications.** When nothing was copied in FluoForge, **Paste** asks the browser for what another application copied (a picture or a plot) and pastes it as Ctrl+V does.
- Some browsers ask first, or do not allow it from a menu; a message then says to press Ctrl+V.
- In a browser that cannot read the clipboard at all, **Paste** is greyed out until you copy something in FluoForge, and its tooltip says so.
- A right-click menu you customised in an earlier version keeps its items: add **Copy** and **Paste**, or **Flip horizontal / Flip vertical**, in **Preferences ▸ Context menu**.

### Rulers and guides

Rulers run along the top and left of the canvas, in the document's unit: millimetres, centimetres with millimetre ticks, inches with eighths, or pixels. Guides are placed and listed in that unit too. They count from the top-left corner of the page, and the left ruler starts again at each page. The selection is shaded on both. **View ▸ Rulers** shows or hides them.

![Recording: a horizontal guide dragged down from the top ruler, a vertical guide dragged from the left ruler, then a panel dragged until it snaps to the horizontal guide](images/guides.gif)

- **Make a guide**: drag from the left ruler onto the page for a vertical guide, or from the top ruler for a horizontal one.
- **Move a guide**: drag it on the canvas, with the Select tool.
- **Delete a guide**: drag it back onto a ruler.
- **View ▸ Guides…** lists the guides with their positions. There you can type a position to add or move one, delete one or all of them, and show or hide the guides. This is also the way to do it all with the keyboard.
- **Margin and column guides**: in **Guides…**, type a margin in mm to get dashed violet guides that far inside every page edge.
  - A figure made for a journal in **Create figure** also gets column guides at that journal's column widths (for example 89, 120 and 183 mm for Nature), measured from the left margin. Untick them in **Guides…** if you do not want them.
  - Journal guidelines state no page margins, so the margin is yours to choose.

Guides are saved with the project and follow undo and redo. Objects snap to them. They are drawn on screen only and never exported.

## 10. Cropping an image

1. Select an image and choose **Crop** (`C`).
2. Drag the blue handles, or type an exact **Width** and **Height** in pixels.
3. Click **Apply Crop** (or **Cancel**).

![Recording: the Crop tool on an image; the bottom-right and top-left handles are dragged inward; Apply Crop leaves the cropped panel](images/crop.gif)

**Square** makes the region a square of the image's shorter side, inside the image, and keeps it square while you resize it.
- Dragging a side handle sets both sides to that length; the opposite side stays in place.
- A corner handle resizes it from the opposite corner.
- If the square reaches past the edge of the image, **Apply Crop** keeps a square of the part that fits.

Cropping is never destructive: the full image stays in the project. **Uncrop** in the options bar restores the full frame.

**Adjusting a crop.** To change a crop without uncropping, select the cropped panel and click **Adjust crop** in the options bar (or choose **Crop** with it selected).
1. The whole image is shown, dimmed outside the crop border, with the border on the current crop.
2. Drag the border elsewhere, or drag its handles to make it wider, narrower, taller or shorter.
3. Click **Apply Crop**. **Cancel** leaves the crop as it was.

**What adjusting keeps.**
- **Place and scale:** the panel keeps its place on the page (its top-left corner) and its scale, so its scale bar stays true.
- **Undo:** the change is one step in History.
- **Linked panels:** insets drawn on it stay on their part of the image, and the panels of a quick figure or series are re-cropped together, as with any crop.
- **The edge of the image:** a border dragged past it keeps only the part on the image.
- **Rotated panels:** they cannot be adjusted. Set the angle back to 0° first, or use **Uncrop**.
- **Flipped panels** can be cropped and adjusted: the whole image is shown flipped the same way, and the crop keeps what the panel shows inside the border.

### Cropping an image to a shape

To show an image inside a circle, an ellipse or any closed outline:

1. Draw a box, a rounded box, an ellipse (Shift for a circle), a block arrow, a triangle, a star or a closed pen path over the image (see [section 14](#14-shapes-paths-and-freehand-drawing)).
2. Select the image and the shape together. **Crop to shape** appears in the options bar.
3. Click **Crop to shape**. The image frame is cropped to the shape, and the shape becomes the image's clipping path. It moves, scales and rotates with the image and stays a true vector clip in SVG and PDF.

![Recording: the Shape tool with Ellipse; a circle is drawn with Shift over the image; the image and the circle are selected together; Crop to shape leaves a round panel](images/crop-to-shape.gif)

**Remove shape crop** (options bar) gives the shape back as an editable shape and restores the image's previous frame.

## 11. Pages and document settings

A figure can have several pages of the same size.
- **Add page:** the page button at the right of the menu bar, **Arrange ▸ Add page**, or Document settings. It adds a page below the last one.
- **Go to a page:** the page menu next to that button scrolls to a page.
- **Between pages:** objects can be dragged from one page to another, and scale bars and insets keep working across pages.

**File ▸ Document settings…** opens a dialog:

![The Document settings dialog: project name, width, height, unit, DPI, the size in pixels, pages with Add page and Remove last page, the next version name, and the recovery and storage lines](images/document-settings.png)

- **Project name**, **Width**, **Height**, **Unit**, **DPI**: click **Apply**, which applies them and closes the dialog. **Close** or Esc closes it without applying.
  - The pixel size of the page at that DPI is shown below.
  - Choosing another **Unit** converts the width and height to it (pixels use the DPI).
  - The numbers are shown to two decimals, but the exact size is kept, so switching back or applying does not change the page by a pixel.
- **Add page / Remove last page** (removing a page that still has objects asks first).
- **Next version name**: an optional name for the next **Save As** version.
- The time of the last browser recovery checkpoint and the storage used. The save state is in the menu bar, next to the figure's name.

---

# Part IV: Annotating

## 12. Scale bars

Scale bars use the image's pixel size, so they stay correct when the panel is resized.

1. Choose **Scale bar** (`S`) and select the image (or several images) that should get a bar.
2. In the panel's **Next bar** section, set **Length (µm)**, **Thickness**, **Color**, **Show label**, **Label size**, **Label gap**, **Corner** and **Margin** (% of the image).
3. A dashed preview appears on each selected image, and the panel tells you how long the bar will be on the page. Nothing is added yet.
4. Click **Attach to corner** (the reference image) or **Attach to corner on all selected images**.

![Recording: the Scale bar tool on a selected image; 20 is typed in Length (µm) and a dashed preview appears; Attach to corner places the 20 µm bar](images/scalebar.gif)

An attached bar follows its image when you move, resize or crop it. The Layers panel and the options bar show each bar's length.

**Editing a bar already placed.** Select it, with any tool. The panel's **Selected scale bar** section shows its length in µm, its image, that image's pixel size and the bar's length in image and page pixels. Its own fields:

![The Scale bar panel with a bar selected: the Selected scale bar section with its length, thickness, colour, label, label size and gap, corner and margin](images/scalebar-panel.png)

- **Length (µm)**: the bar is recalibrated against its image's pixel size, and its label follows ("20 µm").
- **Thickness** and **Color** (the label takes the bar's colour).
- **Show label**: add a label to a bar made without one, or remove it.
- **Label size** and **Label gap**: the label's font size, and the space added between the label and the bar.
  - With a gap of 0, the label sits a quarter of its size above the bar, so it never touches it.
  - Bars made before FluoForge 0.1.78 read 16 px (about 3.8 pt at 300 dpi) with a gap of 0.
  - Without a label, these two fields are greyed out; they show the style a label will take when you tick **Show label**.
- **Corner** and **Margin**.

**A bar is resized only from this section**, so its length always says what it measures (its thickness and label size too).
- **No resize handles:** a selected bar shows only the rotation handle, and **W** and **H** in the options bar are greyed out. It still moves and rotates.
- **Selections and groups:** a selection or a group that holds a bar can be moved and rotated, not resized. Resize the image itself (its bar follows), or change the bar here.
- **Older projects:** a bar stretched by hand in a project saved before version 0.1.93 opens as it was saved; any change in this section redraws it at its true size.

**How changes apply.**
- **Every selected bar:** each change applies at once to every selected bar, as one step in History. A bar in a corner stays in its corner.
- **Next bar stays as it was:** these fields never change the **Next bar** settings, and the next bar's reference image and placement buttons are shown only with the Scale bar tool.
- **Units:** thickness, label size and gap are in pt, like the other sizes (or in document px, see [Preferences](#preferences)).

*Example.* A bar placed at 50 µm without a label is too long for a small inset, and the journal wants the length written.
1. Select the bar, type **20** in **Length (µm)** and press Enter: the bar is now 20 µm long.
2. Tick **Show label**: "20 µm" appears above it.
3. Set **Label size** to **8** pt.

Your next bars are still made at 50 µm without a label.

## 13. Insets

An inset is a magnified view of a region of an image. It stays linked to an outline drawn on the source image.

1. Choose **Inset** (`I`), then drag on an image to draw the outline (**Square** or **Rectangle**; hold Shift for the other). While you drag, the panel shows the outline's size on the page, in source pixels and in µm.
2. Set the outline **colour**, **width** and **dash style**, and the **Inset magnification**. New insets are created at the outline size × magnification.
3. Click **Create inset**. The inset appears next to the image; move and resize it freely.

![Recording: the Inset tool; an outline is dragged on the image; magnification 2.5 is typed and Create inset makes the inset beside it; dragging the outline elsewhere changes what the inset shows](images/inset.gif)

Moving or resizing the *outline* later changes the region the inset shows, without moving the inset itself. An inset has its own channel settings, so you can, for example, show only two channels in the zoom.

**Insets of an exact size.**
1. Tick **Exact outline size** and type a width and height (page pixels).
2. Click on an image to place an outline of exactly that size.

The fields remember the last outline, so insets on different images match. **Apply exact size to selected outline** resizes an existing outline.

![The Inset panel: the outline's size read-out, Square or Rectangle, the outline colour, width and dash style, Exact outline size with its width and height, Inset magnification, Apply exact size to selected outline and Create inset](images/inset-panel.png)

## 14. Shapes, paths and freehand drawing

### Shapes

Choose **Shape** (`R`), click the icon of a shape in the Shape panel, and drag on the canvas, including on top of an image. A click without dragging places one of a default size.

| Icon | What it draws |
|---|---|
| **Box**, **Rounded box**, **Ellipse** | A frame around something; a rounded box's corners are a fifth of its shorter side. |
| **Line**, **Arrow**, **Double arrow** | A line between two points, with no arrowhead, one at its end or one at both ends. Drag from the tail to the tip. |
| **Block arrow** | A wide arrow with an outline and an optional fill. It points right, or left when you drag to the left; turn it with **Angle**. |
| **Triangle**, **Star** | They fill the box you drag. |

- **Several shapes in a row:** the Shape tool stays on after each shape. Choose another icon if you want, and draw the next one.
  - The shape you just drew is selected: resize it by its handles or change its style before drawing the next one.
  - **An object under the mouse is selected instead**, and the same drag moves it. The pointer is a cross where a press draws.
  - **Images, plots, empty frames and layout grids are drawn over**, and so is a group that holds one. Locked objects are too.
  - **An unfilled shape or path** is selected by its outline, so you can draw an arrow inside a frame.
  - **To stop drawing,** press `Esc` or `V` (Select tool). Do this first to select an image, or several objects. `Esc` while dragging drops the shape.
  - With the Select tool, clicking an icon in the Shape panel brings the Shape tool back.
- **With the keyboard:** `Tab` to the icons, ← and → to move between them, `Space` to choose.
- **Squares, circles and regular shapes:** hold Shift (or choose **Square**) for a square, a circle, a triangle with equal sides or a regular star. **Rectangle** and **Square** are greyed for the shapes they mean nothing for.
- **Straight lines and arrows:** hold Shift while drawing to stay horizontal, vertical or at 45°.
- **Style:** set **Stroke color**, **Stroke width**, **Dash style** (solid, dashed, dotted, dash-dot, long dash) and an optional **Fill**.
- **Editing:** selecting a shape shows the same panel, and its changes apply to every selected shape.

**Arrowheads.** The **Arrowheads** section shows for lines and arrows:
- **Start** and **End:** none, filled or open.
- **Size (%):** 50 to 400. At 100 % a head is 4 times as long as the line is wide, at least 10 px, like the heads of Pen paths.
- **What it changes:** every selected line, and the next one you draw. An arrow is a line with a head, so you can turn one into the other here at any time.
- **Older versions** (1.0.7 and before) open such a project with a notice and draw the lines without their heads.

**Stars.** The **Star** section sets the number of **Points** (3 to 12) and the **Inner radius** (10 to 95 % of the outer one: small for thin points), for the selected stars and the next one you draw. A star keeps its box.

**Lines.** A line or an arrow is never a box, whatever its width:
- **Selected,** it shows one round handle at each end and no frame.
- **Drag an end** to move that end only; the other end stays where it is.
  - Hold **Shift** to keep the line horizontal, vertical or at 45° from the other end.
  - The end snaps to page, object and guide edges like a moved object; hold **Alt** to drag it freely.
  - Each drag is one Undo step.
- **Drag the line itself** to move it. Click on the line: a click in the empty space beside a slanted line does not select it.
- **The Line section** of the Shape panel, with one line selected:
  - **Length** and **Angle** (in degrees, clockwise from the line's first end: 0 points right, 90 down);
  - **Horizontal** and **Vertical** buttons.

  All of them keep the line's middle in place. The options bar's **Angle** and its quarter-turn arrows also turn a line around its middle; **W** and **H** stretch it (a flat line's 0 cannot be typed: use **Length**).
- **Its width** is only the **Stroke width** setting. Resizing a selection or a group that holds a line moves its ends, never its width, and the line stays two points.
- **Lines from older versions** open with the same two handles, at the same place and with the same look. A line stretched by a side handle before 1.0.6 is made two plain points again when opened.
- **Bending a line:** right-click it and choose **Modify points**. It is edited like a path (see [Pen and paths](#pen-and-paths-arrows-outlines)). If you add a point or bend it, it becomes a path, which keeps its look and gains the Path panel's options. If it ends as two plain points, it stays a line.

![The Shape panel: the nine shape icons; Rectangle or Square; the stroke colour with its palette, stroke width, dash style and fill](images/shape-panel.png)

New shapes and paths start with a yellow stroke. The colour pickers offer bright colours, pastels, darker shades and greys, plus the pure ImageJ channel colours (red, green, blue, magenta, cyan and yellow), so outlines can match a channel exactly.

### Pen and paths (arrows, outlines)

Choose **Pen / Path** (`P`) to draw lines, arrows and free outlines.

![Recording: the Pen / Path tool with Filled arrow at the end and width 2; a click, then a click and drag for a curve, then a double-click finishes a curved arrow pointing at a cell](images/pen-arrow.gif)

- **Nodes:** click to add a straight node; click and drag to pull out Bézier handles for a curve. Straight and curved segments can be mixed.
- **Finishing:** double-click or press Enter to finish, and Escape to cancel.
- **Closing the path:** come back to its first node. Once the path has three nodes, the first one is highlighted when the pointer comes near it and the line snaps onto it; click there to close the path.
- **Constraints:** Shift constrains to 45° angles. Ctrl snaps to nearby nodes and object edges or centres.
- **Style:** colour, width, opacity, dash style, line cap and join, and an arrowhead at the start and/or end:
  - **Filled arrow:** a solid triangle.
  - **Open arrow:** two strokes in the line's width, cap and join, never dashed; the line runs to the tip.
- **Arrowhead size:** 4 times the line width long (at least 10 px), and 0.9 times its length wide.
  - Like the line width, it keeps its size on the page when you resize the path, also when you stretch it unevenly or resize a group holding it.
  - The line stops inside the arrowhead, near its base, so it does not show through the head and its cap never sticks out of the tip.
  - On a curved arrow, the head follows the line under it, so the middle of its base sits on the curve.

**Editing a path later.** Right-click it and choose **Modify points** (or select it and click **Edit nodes**). Then:
- drag nodes and handles;
- double-click a segment to insert a node;
- use **Corner / Smooth**, **Delete node**, **Straight segment / Curve segment** and **Close path**;
- hold Alt while dragging a smooth node's handle to break the symmetry.

While you edit, the right-click menu also has **Add point here** (on the segment nearest to where you clicked), **Delete point** (the selected one) and **Done modifying points**. Escape, **Done editing** or a click outside the path returns to normal selection. The whole edit is one step in History, so one Undo takes it back.

### Freehand drawing

Choose **Freehand** (`B`) and drag with the mouse, a pen or one finger (on a tablet, after the short wait that tells one finger from two). The line follows the pointer while you draw.

![Recording: the Freehand tool; a loop is dragged around a cell back to its start; released, it becomes a closed, smoothed path](images/freehand.gif)

**When you release it.**
- It is smoothed into a few curves and becomes an ordinary path, the kind the Pen makes.
- Its colour, width, dash style and arrowheads are set in the **Pen / Path** panel, before or after drawing.
- **Modify points**, undo, saving and the SVG and PDF exports (vector curves) work as for any path.
- Drawing a line is one step in History, and the Select tool comes back with the new line selected.

**Its options.**
- **Smoothing** (in the Pen / Path panel, 3 px by default): how far the smoothed line may pass from the points you drew, in screen pixels.
  - It acts the same at every zoom, so zoom in to draw finer detail.
  - Higher values give fewer, rounder curves.
  - At **0**, every point drawn is kept, joined by straight segments.
- **Closing a line**, as with the Pen: come back to where you started.
  - Once the line has gone away from its start, the start is highlighted when the pointer comes near it (12 screen pixels), and the line snaps onto it.
  - Release there and the line is closed, joining its start smoothly. Move away again to go on without closing.
- **Close the path** closes every line you draw, wherever you release it, for outlines.
- **Smooth path** smooths a selected path again from its points, with the Smoothing set: for example a line drawn at 0, or a Pen path with many points. It is one step in History.

*Example.* To outline a cell by hand:
1. Zoom in on it and choose **Freehand**.
2. Drag around the cell, back to where you started.
3. When the start is highlighted, release. The outline is a closed path of a few smooth points that stays within 3 screen pixels of what you drew.

Then set a dashed style in the panel, or use it to [crop an image to its shape](#cropping-an-image-to-a-shape).

## 15. Annotations (arrows, markers, ROIs, linked labels)

Select an image first, then choose **Annotate** (`A`).
- **Linked to the image:** every mark and ROI is linked to that image (or, with several images selected, to the one you click on). It moves with the image, and keeps its place on it when the image is resized; its own size stays.
- **Moving a mark:** drag it elsewhere, and it keeps its new place on the image.
- **No image selected:** a click places nothing, and the panel says to select one.

![Recording: the Annotate tool on a selected image; two arrowheads point at cells; an asterisk marks another; an ROI box is dragged and labelled ROI 1; then the Channels and Z position labels are added](images/annotate.gif)

The icons at the top of the **Annotate** panel choose what a click places. The one chosen stays pressed, and the tooltip gives the mark's name and says whether to click or drag. With the keyboard, `←` and `→` move between the icons and `Space` chooses. Below them, set the mark's **Color** (yellow by default) and **Size** (its height in pt; an arrow is three times as long).

The marks, in the order of their icons:

- **Filled arrow** and **Open arrow**: a Pen path coming from the upper right, its tip on the point clicked. Edit it afterwards like any path (nodes, arrow ends, width).
- **Arrowhead only**: a filled head without a line, its tip on the point clicked, as used to point at cells.
- **Asterisk**, **Dot**, **Triangle** and **Star** markers, centred on the point clicked. They are shapes: recolour them in the Shape panel.
- **ROI box** and **ROI ellipse**: drag to draw a dashed outline (or dotted, long dash or solid: **ROI outline**). Shift keeps it square or round.
  - Each ROI gets a label, "ROI 1", "ROI 2" (the first free number), just above it.
  - The label follows the outline when you move or resize it. Drag the label elsewhere and it keeps its new place from the outline.
  - Deleting the outline deletes its label.

The tool stays active for the next mark or ROI on the same image; press `V` (Select) to finish. Deleting the image deletes its marks and ROIs; a mark copied without its image is pasted as a free mark.

**Labels linked to the image.** Select an image, choose **Annotate**, then click:

- **Channels**: the shown channel names, each in its channel's colour (as [channel labels](#panel-labels)), in the top-left corner.
- **Z position**: in the bottom-left corner.
  - For a slice: its depth from the first slice ("z = 3.5 µm", or "z 8/25" when the file has no Z step).
  - For a projection: the depth it covers ("MIP z 0–12 µm").
- **Time**: the time of the frame shown, frame × interval ("t = 2:30 min"), in the top-right corner.
  - The interval comes from the file (ImageJ `finterval`, in its time unit, or OME `TimeIncrement`).
  - Type it in the Channels panel's **Frame interval (s)** when the file has none, or to replace it.
  - Without an interval, the frame number is shown ("t 6/40").
- **Magnification**: for an inset made with the Inset tool, how much larger it shows its source pixels than the source image does ("3×"). Bottom-right corner.

**How a linked label behaves.**
- **It follows its image** when the image is moved or resized.
- **It updates itself** when you show another slice or frame, rename a channel or resize the inset.
- **Moving it:** drag it elsewhere (also outside the image) and it keeps that place.
- **Editing it:** your text is kept from then on.
- **Deleting and copying:** deleting the image deletes its labels; a label copied without its image is pasted as ordinary text.

## 16. Text, captions and panel labels

### Text

1. Choose **Text** (`T`) and click where the label should go, including on top of an image.
2. A box with the word **Text** appears, ready to edit, with the word selected: type, and your text replaces it. Press Esc (or click elsewhere) when you are done. If you leave without typing, the box keeps the word **Text**.

To make a box of a given size, drag a rectangle instead: the text box fills it, and the text wraps inside it (the box keeps the size you drew, and grows only if the text needs more room). Click an existing text box to edit it.

![Recording: the Text tool; a box dragged beside an image; "Ca2+, 37 °C" is typed; "2+" is highlighted and made superscript; after Esc, Size 10 and Bold change the whole box and the superscript keeps its place; the Text panel holds its options](images/text.gif)

![The Text panel: font, size, Match size, text colour, box background and border, border width, Snap when resizing, bold, italic, underline, superscript and subscript, special characters, and the alignment buttons](images/text-panel.png)

- **Match size.** With two or more text boxes or labels of different sizes selected, **Match size** gives them all the smallest of their sizes, so each still fits its place (one undo step). A channel or condition label's band takes the thickness of its new size.
- **Font, Size, Text color, Bold / Italic / Underline.**
  - **Built-in fonts:** Liberation Sans, Liberation Serif and Liberation Mono are built in and embedded in PDF exports; change other fonts to one of these before exporting a PDF.
  - **Their names:** the list names them by the font they replace. They have the metrics of Arial, Times New Roman and Courier New, so text keeps its width and line breaks where a journal asks for those fonts.
  - **Size** is in pt at print size (or px, see [Preferences](#preferences)).
- **Box**: a text box has its own width and height, independent of the font size.
  - Drag the side and top/bottom handles (or type W/H in the options bar) to resize the box; corner handles scale the text itself.
  - The **Size** field always shows the real font size.
  - While you resize, the moving edge snaps to the guides, page edges and other objects, as it does when you move the box. Untick **Snap when resizing** in the Text panel (or in [Preferences](#preferences)) to resize freely, or hold Alt.
- **Alignment**: left / centre / right, and **Top / Middle / Bottom** inside the box. **Center both** centres it both ways.
- **Box background** and **Box border** (with **Border width**) turn a text box into a caption or a label patch.
- **Styling part of the text**: double-click into the text, highlight some words, and use the controls (colour, bold, italic…). Gene names in italics and coloured words are made this way.
  - **What the controls change:** the highlighted words, while they are highlighted. After a first change they stay highlighted, so you can go on (a size changed with the arrows, then typed; a colour dragged). The Bold, Italic and Underline buttons show the style of the highlighted words.
  - **The whole box again:** press Esc, click the canvas, type, or select something else. The highlight goes, and the controls change the whole box.
- **Superscript and subscript** (x² and x₂): highlight the characters (Ca²⁺, CO₂) and click the button; click it again to take it off.
  - With nothing highlighted, it applies to the whole box.
  - A superscript or subscript keeps its size and shift relative to the text when you change the font size, and exports at the same place in SVG, PDF and TIFF.
- **Special characters**: open **Special characters** under the style buttons and click a character. It goes in at the caret, or replaces the highlighted text, and you can go on typing.
  - **What is offered:** µ, °, ±, ×, ≤, ≥, Greek letters (α–ω, Γ, Δ, Σ, Φ, Ψ, Ω), arrows (← → ↑ ↓ ↔ ↕) and other signs (•, –, —, †, ‡, §, ∞, √).
  - **In PDF:** every one of them is in the three Liberation fonts, in all four styles, so PDF export embeds it.

### Panel labels

Choose **Panel label** (`L`) to open the **Panel label** panel. It adds two kinds of labels to the panels you select:

- a **channel label** against one side of each panel, as long as that side: the channels the panel shows, each in its colour (for example **Ch2-FLAG** in green and **Ch3-WGA** in red);
- a **condition label**: one name for all the selected panels (a treatment or genotype, for example), as long as all of them together; or one for each row, each with its own name (see [One condition label per row](#one-condition-label-per-row)).

**Adding them.**
1. Select the panels: a [quick figure](#7-quick-figure-split-channel-montage) row, a column of a [layout grid](#8-laying-out-panels-with-the-grid-tool), several rows, or any panels you placed.
2. Tick **Channel label**, **Condition label** or both.
3. Click **Add labels** at the top of the panel.

Everything is added in one step, which **Undo** takes back.
- **The button:** it is greyed out until panels are selected and at least one label is ticked, and the line under it says how many panels (and rows) the labels go against.
- **Nothing by itself:** choosing the tool adds nothing.

![Recording: three panels selected; the Panel label tool; the layout "Row: channel labels above, condition label on the left" is chosen, Control is typed as the condition, and Add labels puts the channel labels above the panels and Control on the left](images/panel-labels.gif)

**Names in labels.** In a channel label and the Annotate tool's channel label, each channel is written "Ch", its number, "-" and its name: **Ch2-DAPI**.
- **Length:** each name has at most 10 characters, "Ch2-" included. A longer one is cut and ends with ".": a channel 1 named *Membrane* is written **Ch1-Membr.**.
- **No name:** a channel without a name, or named only "Ch 1", is written **Ch1**.
- **The number:** the channel's place in the file.
- **The whole name** stays in the Channels panel, Image info and the figure report, and you can always edit a label's text.
- **Older labels:** labels made before version 0.1.73 keep the whole names they had. Quick figure headers follow their own rule (see [Headers](#7-quick-figure-split-channel-montage)).
- **The colour:** the channel's colour table at its maximum, so a green channel is written in pure green and a viridis channel in yellow.
- **Hidden channels** are left out.

**Layout.** Pointing at a layout button (or moving to it with Tab) shows a small example: 3 channels and 2 conditions, with empty placeholder panels, the channel labels Ch 1, Ch 2 and Ch 3, and the condition labels Control and Treated. The five layouts:

| Layout | Channel labels | Condition label |
|---|---|---|
| **Rows: channel labels above the top row, a condition label on the left of each row** | above the top row's panels only, on black bands | on the left of each row, each with its own text (**One per row**), white boxes with a black border, reading from bottom to top |
| **Row: channel labels above, condition label on the left** | above each panel, in its channel colour on a black band as wide as the panel | on the left, a white box with a black border, turned to read from bottom to top, as tall as the panels |
| **Row: channel labels below, condition label on the right** | below each panel, in colour on the page (no band) | on the right, turned to read from top to bottom |
| **Column: channel labels on the left, condition label on top** | on the left of each panel, on a black band as tall as the panel, reading from bottom to top | above the column, as wide as the panels |
| **Column: channel labels on the right, condition label below** | on the right, reading from top to bottom | below the column |

Change any option below the layout buttons and no button stays chosen; a line says the options are **Custom**. **Gap (mm)** is the space between the panels and their labels (1 mm by default). Then come the two parts, each under a line with its tick box; the settings of a part that is not ticked are greyed out:

![The Panel label panel: Add labels, the five layout buttons, the gap, the Channel label part (which panels, side, band, reads) and the Condition label part (how many, text, side, fill, border, reads)](images/panel-labels-panel.png)

- **Channel label**: **Which panels**, **Side** (top, bottom, left or right), **Band** (black, white, or none: on the page) and **Reads** (bottom to top or top to bottom, for labels on the left or right).
- **Condition label**: **How many** (one for all the selected panels, or one per row), **Text** ("Condition" by default) or a text field per row, **Side**, **Fill** (white, black or none), **Border** and **Border color**, and **Reads**.

**Which panels get channel labels.** With several rows of panels selected (or several columns, for labels on the left or right), choose:

- **Every row**: each row gets its own channel labels;
- **Only the top row** (the words follow the side: **Only the bottom row**, **Only the first column**, **Only the last column**): only the row or column on the labels' side gets them. They name the channels of that row's images: a note says so, and a warning tells you if a panel in another row shows other channels.

Rows and columns are found from where the panels are on the page, so this works for panels placed by hand.

#### One condition label per row

With several rows selected, the Condition label part asks **How many, when several rows are selected**:

- **One for all the selected panels**: one condition label along all of them, with the **Text** field's text;
- **One per row: each row its own text**: the **Text** field gives way to one field per row of the selected panels, from top to bottom (**Row 1 (top)**, **Row 2**…; "Condition 1", "Condition 2"… until you type). **Add labels** puts a condition label on the left (or right) of each row, as long as that row, with its own text. The condition labels made together share one text size.

**Other cases.**
- **Condition label on top or below:** it is the same per column: **One per column**, with fields **Column 1 (left)**, **Column 2**….
- **One row selected:** the choice is greyed out, and one condition label is made with the **Text** field's text.
- **After Add labels:** the panels stay selected, so the fields keep what you typed.

*Example:* two rows placed by hand, control above and KO below.
1. Click the layout **Rows: channel labels above the top row, a condition label on the left of each row**. It chooses **Only the top row** and **One per row**.
2. Select both rows.
3. Type "Control" in **Row 1 (top)** and "KO" in **Row 2**.
4. Click **Add labels**.

The channel labels go above the control row only, and "Control" and "KO" each on the left of its row, in one step. Each condition label then follows its own row. This works the same for a quick figure of several images (one row each) and for a layout grid of several rows.

**What a channel label shows.**
- **Its channels:** the ones its panel shows, each in its colour; a merge panel lists all of them.
- **On a black band:** a colour that would not show is written in white.
- **On a white band or on the page:** only white is written in black; yellow and cyan keep their colour.
- **With a condition label on the same side:** the condition label goes outside the channel labels.

**Text size.**
- **Channel labels:** those added in one click share one text size, the largest that fits all of them (the default size, smaller when a channel label would not fit its panel).
- **Condition label:** it has its own size, found the same way, so a long condition does not make the channel labels smaller.
- **Labels added later**, on other panels, get their own size. To make them match, select them and click **Match size** in the [Text panel](#text), or type a **Size**.
- **Older labels:** those made before version 0.1.87 keep their sizes.
- **After Add labels:** the panels stay selected, not the labels. Click a label to select it on its own; a size typed then is its own (the channel labels and the condition labels are not linked).

**Band thickness.** A label's band can be made thicker or thinner: its height for a label on top or below, its width for a label turned on the left or right.
- **Changing it:** select the label and drag the handle across its band. These are the only handles a label shows: its length follows its panels and its angle its side. You can also type its thickness in **H** in the selection bar (**W**, its length, is greyed out).
- **Its limit:** the band never gets thinner than its text.
- **Labels that follow together:** labels of the same kind made by the same **Add labels** take the same thickness. Widen one row's condition label and the other rows' condition labels widen too (the other columns', for labels on top or below). Make one channel label taller and the other channel labels made with it follow.
- **Kinds stay apart:** channel labels and condition labels never change each other's thickness, but a condition label on the same side moves out when the channel labels get thicker.
- **Resized on their own:** labels added by another **Add labels**, pasted labels (linked to the other labels pasted with them) and labels made before version 0.1.89.
- **Undo:** one undo step.

**How labels follow their panels.**
- **Moving and resizing:** the labels stay against their panels when the panels are moved (dragged, with the arrow keys or by typing a position), resized, cropped (a quick-figure row cropped and laid out again) or swapped in a grid.
- **Renaming:** rename a channel or change its colour, and its channel label follows at once. Edit a channel label's text and your text is kept.
- **Deleting:** deleting a panel deletes its channel label, and the condition label shrinks to the panels left.
- **Replacing:** to change the labels of some panels, select them and click **Add labels** again; their old labels of the kinds ticked are replaced.
- **Copying:** copying panels with their labels makes a copy linked to the copied panels; a label copied without its panels is plain text.
- **Styling and export:** the labels are ordinary text boxes, so font, size and colours can be changed with the [Text panel](#text). They are exported as text, turned as on the page, in SVG and PDF, and drawn in TIFF and PNG.

**Before version 0.1.86** the tool was called Channel legend and could also add one text box listing all of an image's channels. Such boxes in your figures are ordinary text boxes: they open, and are edited with the Text panel, as before.

---

# Part V: Saving and exporting

## 17. Layers and History

### Layers

The **Layers** panel, in the Inspector's **Layers** tab (or [kept open](#keeping-panels-open) on the left), lists every object, frontmost first. Click a name to select the object; the up and down arrows move it forward or backward.

<img src="images/layers.png" alt="The Layers tab: every object frontmost first, each with its eye, padlock and crosshair toggles; images in a group show a chain icon with the group's number" width="300" align="right">

Each row has three toggles:

- **Eye**: show / hide (**Show all** / **Hide all** for every object).
- **Padlock**: layer lock (cannot be selected, moved, edited or deleted).
- **Crosshair**: position/size lock (cannot be moved, resized or rotated; channels, colours and text stay editable).

**Groups and badges.**
- **Comparison groups:** their images ([section 5](#comparison-groups)) show a chain icon after their name, and a ⚠ badge when the group's settings differ. Click the badge to match the group to that image.
- **Ungroup** splits a selected group.

**From the keyboard.** Tab to a name and press Enter or Space to select it; ↑ and ↓ (Home, End) go to the other names. Each button says which layer it acts on, for screen readers too (for example "Hidden: Text "Title"", pressed when the layer is hidden).

<br clear="right">

### History

Every change is a step in the **History** panel (the Inspector's **History** tab, or kept open on the left), with a readable name and its time ("Added Stack A.tif", "Added scale bar 20 µm", "Changed channels of 2 objects", "Changed Z plane of …", "Cropped image1.tif to shape").

<img src="images/history.png" alt="The History tab: each step with its name and time, the current one highlighted" width="300" align="right">

**Going back.**
- **Click a step** to go back to it. Later steps stay listed for redo until you make a new change.
- **Undo / Redo** (Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z) move one step at a time.
- **How many:** up to 200 steps are kept.

**What undo redraws.** Only what the step changed: a moved, resized or rotated panel goes back to its place, a panel whose channels changed is drawn again, and the rest of the figure is left as it is. On a figure of 60 panels, a step takes a few hundredths of a second.

<br clear="right">

## 18. Saving, versions and recovery

**Saving.**
- **Save Project** (Ctrl+S) writes a `.fluoforge` file containing the editable figure and one copy of every original image, so you can reopen it later and change anything. In Chrome and Edge you pick the file once and later saves overwrite it; other browsers download a new copy each time.
- **Save As** saves to a new file as a new version that keeps the earlier history.
- **What is in the file**: a `.fluoforge` file is a zip with `manifest.json`, one editable state per saved version under `versions/`, and one copy of every distinct original image under `sources/`. **Save Project** updates the current version; **Save As** adds a child version.
- **Versions** lists the versions stored in the project and lets you restore one.

**Opening.**
- **Recent projects** (Chrome and Edge): every project opened or saved to a file is listed on the empty screen, newest first, so you can open it again with one click (see [The start screen](#the-start-screen)).
- **From the file manager**: with FluoForge installed (Chrome, Edge), double-click a `.fluoforge` file to open it in a new FluoForge window (see [Installing and working offline](#installing-and-working-offline)). **Save Project** can then save back into that file (the browser may ask for permission first).
- **Open project** opens a `.fluoforge` file.
  - **Older formats open too:** `.mfcproj.zip` files (FluoForge up to 0.1.2) and the older `.mfcproj.json` and `.gz` formats (v0.18–v0.19).
  - **Saving them:** saving such a project writes a `.fluoforge` file. A project that was opened from a file in Chrome or Edge keeps saving to that file until you use **Save As**.
  - **v0.18–v0.19 projects:** scale bars and groups are converted, and a scale bar's length is read from its label.
- **Converted projects keep their original.** The first time you save a project that had to be converted from an older format, the version you opened stays in the file unchanged, and the converted figure is saved as a new version ("Updated by FluoForge …"). **Versions** lists both, so you can go back.
- **Projects from a newer FluoForge** open with the message "Saved by FluoForge v…; some content may not display": this version shows what it understands.
  - Saving keeps everything else unchanged, so the newer version still finds it.
  - Export is refused while the figure holds content this version cannot draw; export it with the newer version.

**Recovery and browser storage.**
- **Storage**: below the recovery status, FluoForge shows how much browser storage it uses and how much is available.
  - After the first recovery draft it asks the browser to keep this data. Firefox may ask you for permission; allowing it stops the browser from clearing drafts when space runs low.
  - If the browser storage is full, the recovery status says so and drafts pause. Your figure is not affected, so save it to a file. Drafts resume when space is freed.
- **Recovery**: while you work, the browser keeps recovery checkpoints. If the tab is closed or crashes, FluoForge offers to recover the draft the next time it opens (only when the draft is newer than your last save). Recovery drafts are not a replacement for saving, and they do not become project versions until you save.
- **Closing with unsaved changes:** closing or reloading the tab asks for confirmation.
- **Replacing a figure with unsaved changes:** **New figure…**, **New from template…**, **Open project…**, **Open sample figure** and a recent project first ask **Save changes?**
  - **Save** saves the project (to its file, or to one you choose), then goes on. If the save does not happen, for example because you cancel the file chooser, the figure stays open.
  - **Don't save** goes on: the changes since the last save are not kept in a project file.
  - **Cancel** (or Esc) keeps working on the figure.
  - **Open project** asks once you have chosen the file.
  - A figure with no changes since it was opened or saved is replaced without the question.

## 19. Exporting the figure

The **Export** menu offers:
- **Export…**, the dialog with every setting;
- four formats, each exporting every page at the document resolution in one click;
- **Copy for other software…**;
- **Export panels (zip)…**;
- a **Figure report…**.

Its top shows the [figure check](#checking-the-figure-before-export) summary, with **Review**.

![The Export menu: the figure check summary with Review, Export…, Export TIFF (flattened RGB), PNG, SVG and PDF, Copy for other software…, Export panels (zip)… and Figure report…](images/export-menu.png)

| Format | What you get | Use it for |
|---|---|---|
| **TIFF (flattened RGB)** | One RGB image per page, losslessly compressed (Deflate by default), with the DPI written in the file. | Journals that want raster figures. |
| **PNG** | One image per page, with the DPI written in the file. | Slides, the web, quick previews. |
| **SVG** | One file per page, at the page's real size (in mm, or in cm or inches for documents in those units; the page is a whole number of pixels, so 180 mm at 300 DPI is written 180.0013 mm), so Inkscape and Illustrator open it at the right size at any DPI. Text, shapes, paths, arrows, scale bars and clip paths stay as vectors; each image is embedded (cropped) at the output resolution, never enlarged beyond its source pixels. | Final touches in Inkscape or Illustrator. |
| **PDF** | One PDF with one page per figure page; vectors stay vectors and the Liberation fonts are embedded. | Submission and sharing. |

**How exports are made.**
- **From the original data:** images are always re-composited from the original channel data at full resolution, never from the screen preview.
- **Panel sizes:** a panel printed smaller than its source is averaged down from the source pixels; a panel printed larger keeps its source resolution and is never enlarged.
- **Dashed outlines** keep their dash lengths in Inkscape and when resized.
- **File names:** exports are named after the project, and characters that are not allowed in file names are replaced. Multi-page SVG, TIFF and PNG exports add `_page-1`, `_page-2`, …
- **The pasteboard:** objects outside a page are not exported, however far from the page they are shown.

### The Export dialog

**Export ▸ Export…** (Ctrl+E) sets everything before exporting, and shows the [figure check](#checking-the-figure-before-export) summary (it never blocks an export):

![The Export dialog: Format, Pages (all, current or a list), Resolution with its unit, Transparent background, TIFF compression, Include the figure report, the figure check line, Cancel and Export](images/export-dialog.png)

- **Format**: TIFF, PNG, SVG or PDF.
- **Pages**: all, the page you are looking at, or a list such as `1-3, 5`. PDF puts them in one file; the others write one file per page.
- **Resolution** for TIFF and PNG, from the document's, in the unit chosen next to it:
  - **dpi** or **ppi** (per inch; for a digital image they are the same number), or **dpc** or **ppc** (per centimetre). Changing the unit converts the value, so 300 dpi becomes 118.11 ppc.
  - The allowed range is 30 to 2400 dpi (11.81 to 944.88 per cm).
  - A TIFF exported in dpc or ppc stores its resolution in pixels per centimetre, so ImageJ and other programs show the value you typed. A PNG always stores pixels per metre, at the same resolution.
  - Above the document's resolution, panels printed smaller than their source get more of their source pixels; no image is ever enlarged beyond its source.
- **Transparent background** for TIFF (RGB with alpha), PNG and SVG: the empty page is left transparent instead of white.
- **TIFF compression**: Deflate (smallest), LZW (for older software) or none. All three are lossless.
- **Include the figure report**: also saves `<figure>_report.md` and `<figure>_report.json`.

The dialog remembers your choices until you close the page.

### Exporting the panels

**Export ▸ Export panels (zip)** writes `<figure>_panels.zip` with, for every image panel on the pages:

- `<letter>_merge.png`: the panel's crop at source resolution, as displayed (channels, LUTs, ranges, gamma, invert, despeckle, brightness and contrast);
- `<letter>_<channel>.png`: each shown channel alone in grey, through its own display range, gamma, invert and despeckle.

**About the files.**
- **Names:** the letter is the one- or two-letter label (`A`, `b`, `(c)`) nearest the panel's top-left corner; panels without one are named `panel-1`, `panel-2`, …
- **Calibration:** each PNG records the pixel size when it is set.
- **Also in the zip:** `figure-report.json` and a `README.txt` describing each file.
- **Shape crops:** crop-to-shape masks are not applied to these PNGs.

### Copying to other software

**Copy out** (at the right of the menu bar), **Export ▸ Copy for other software…**, the right-click menu or Ctrl+Shift+C put the figure on the clipboard. It is rendered from the source data like an export, ready to paste into PowerPoint, Word, Keynote, Inkscape, Illustrator, Figma or an e-mail with Ctrl+V.

![The Copy for other software dialog: what (the page or the selection), as (vector picture, bitmap, both or SVG code), PNG resolution, transparent background, Close and Copy](images/copy-out.png)

- **What**: the page you are looking at, or the selected objects, cropped to their box (chosen when something is selected). Right-click an object for **Copy for other software…** on the selection, or an empty part of a page to copy that page; the Menu key and Shift+F10 open the same menu.
- **As**:
  - **Vector picture (SVG)**: stays sharp at any size, for PowerPoint, Word, Keynote, Inkscape and Illustrator.
  - **Bitmap (PNG)**: pixels at the resolution you choose (the document's by default), for any program.
  - **Both**: SVG and PNG together; each program pastes the one it reads. The default.
  - **SVG code (text)**: the SVG source, which Figma, Inkscape and Illustrator paste as editable vectors.
- **Transparent background**: leave the background clear instead of white.

**Browser limits.**
- **Where copying works:** browsers allow copying pictures only on `https://` and `localhost` pages, so a FluoForge opened as a file (`file://`) cannot copy. Use Export there.
- **Firefox:** it cannot put SVG pictures on the clipboard, so it copies the SVG code instead (and, for **Both**, the PNG).
- **Fonts:** when an SVG picture is copied, the browser removes its embedded fonts. The text keeps its font name, and the other program uses that font if it is installed on the computer. Install the Liberation fonts, or paste the PNG, for an exact look.

### Figure report (Methods and adjustments)

**Export ▸ Figure report…** lists every image panel on the pages (insets included, hidden objects and the pasteboard left out). For each it gives:

![The Figure report dialog: the number of panels and source files, the Methods paragraph built from the figure's values, Copy paragraph, Close, and downloads as Markdown, CSV and JSON](images/figure-report.png)

- the source file: name, SHA-256 checksum (the same one the project uses to store it), format, dimensions, channels, Z slices, time frames, bit depth, and pixel size with where it came from;
- the crop, in source pixels (and in µm when the pixel size is set), and the shape of a crop-to-shape mask;
- the Z projection (maximum or mean of all slices, or the single slice) and the time frame;
- every channel: name, whether it is shown, LUT, display minimum and maximum, gamma, invert and despeckle (ImageJ's Despeckle, a 3 × 3 median);
- brightness and contrast, rotation and flip;
- the printed size in mm and the effective resolution: source pixels per printed inch, against the document DPI, and the size in pixels the export writes. A panel below the document DPI is flagged (exports never enlarge images, so such a panel prints with its own pixels).

**What you can do with it.**
- **Methods paragraph:** the dialog builds it only from these values. Click **Copy paragraph** and paste it into your manuscript, then check it.
- **Downloads:** **Markdown**, **CSV** (one row per channel of each panel, for a spreadsheet) and **JSON** download the full report as `<figure name>_report.md`, `.csv` or `.json`.
- **No date:** the same figure always gives the same report.

**Exports carry the report with them**, so a figure file keeps its own provenance.
- **SVG:** each file has the JSON of the panels on its page in a `<metadata id="fluoforge-report">` element.
- **PDF:** the file has the JSON of the whole figure in its *Subject* document property, with the figure name as *Title* and FluoForge as *Creator*.

File names in the report are as they were imported, so they can reveal how your files are named.

### Checking the figure before export

The **Check figure** panel in the Inspector reviews the figure every time it changes (click **Check now** to run it at once), and the top of the **Export** menu shows the same summary with a **Review** button. Nothing here blocks an export.

<img src="images/check-figure.png" alt="The Check figure panel: Check now, the number of warnings, and findings such as channels clipped to black, each with Dismiss…" width="300" align="right">

| Finding | Severity |
|---|---|
| An image has a pixel size but no scale bar, on it or on another panel of its row | Warning |
| An image has no pixel size | Info |
| Red and green are both shown in one merged panel (use magenta and green) | Warning |
| A panel has no text label near it, at the start of its row or above its column | Warning |
| Panels of a comparison group show a different range, LUT or gamma | Error |
| More than 1 % of a shown channel's pixels (in the panel's crop) are at or above its maximum, or at or below its minimum | Warning |
| A channel's gamma is not 1, or brightness or contrast is not 0: state it in the legend or Methods | Info |
| A panel is printed larger than its source pixels, or below 300 dpi | Warning |
| Text is smaller than 5 pt or larger than 8 pt at print size | Warning |
| An inset's outline on its source panel is hidden or deleted | Warning |
| An object is on the pasteboard and will not be exported | Info |
| An empty frame (from a [template](#templates)) is waiting for an image and will not be exported | Info |

**Reading the findings.**
- **Order:** errors come first, then warnings, then information.
- **Click a finding** to select its object (or every panel of a comparison group).
- **The limits:** the text size and resolution limits are the default ones (5–8 pt, 300 dpi), or those of the journal chosen in **Create figure**; the panel says which. A journal that states no maximum text size gets none.

**Dismissing a finding.** To dismiss a finding for this project, click **Dismiss…**, type why (for example "printed at the journal's column width") and press Enter.
- Dismissed findings are listed under **Dismissed**, where **Restore** brings one back.
- They are saved with the project, follow undo and redo, and appear with their notes in the figure report.

<br clear="right">

### From a coding agent or a script

A coding agent (Claude Code, Codex, Antigravity…) or a script can build a figure and export it without the mouse. **[docs/AGENTS.md](AGENTS.md)** explains both ways:

- **One command** on a computer with the FluoForge folder and its development tools (`npm install`): `node tools/fluoforge-cli.mjs figure.json --out out` runs a short JSON "figure script" in a headless browser and writes the SVG, PDF, TIFF or PNG files. The script can make a new figure, import images, make a quick figure, add scale bars and panel letters, set channels and export.
- **In the page**, `window.FluoForge` offers the same calls to an agent that drives a browser itself.

Both do what the interface does, through the same code, so the files are those of the same figure made by hand. Nothing is sent anywhere: the app opens no port and accepts no remote control, and the command reads only the files its script names.

---

# Part VI: Customising and reference

## 20. Themes, colour-vision preview and preferences

**View ▸ Theme** switches the interface between Light · Lavender, Light · Sage, Dark · Plum and Dark · Slate. It does not change the figure, and the choice is remembered in this browser.

Until you choose a theme, FluoForge follows the computer's light or dark setting: Light · Lavender or Dark · Slate, switching when the setting changes. If the computer is set to reduce motion (an accessibility setting of Windows, macOS, Linux desktops and phones), nothing in the interface slides, turns, fades or spins, from the first start.

![The Dark · Slate theme with the example figure: dark menu bar, tool rail and Inspector; the page stays white](images/dark-theme.jpg)

### Colour-vision and grey-scale preview

The **eye button** at the right of the menu bar (next to the page controls), **View ▸ Colour-vision preview**, or **Shift+V** (the next preview each time) shows the canvas as people with a colour-vision deficiency see it, or as a black-and-white print. Use it to check that red and green, or a LUT, can still be told apart.

<img src="images/vision-menu.png" alt="The colour-vision preview menu: Normal, Deuteranopia, Protanopia, Tritanopia and Grey-scale" width="270" align="right">

- **Deuteranopia:** no green cones, the most common.
- **Protanopia:** no red cones.
- **Tritanopia:** no blue cones.
- **Grey-scale:** as in a black-and-white print.

**A view only.**
- **Nothing changes:** the figure, the project, undo and the exports stay as they are.
- **Not remembered:** FluoForge always starts in normal colours.
- **While a preview is on:** the eye button shows its short name (for example *Deutan*) and a badge over the canvas says so. Click the badge's **Normal** button (or choose Normal) to turn it off.
- **The methods:** the simulations use the matrices of Machado, Oliveira and Fernandes (2009) at full severity; grey-scale uses relative luminance (Rec. 709).

<br clear="right">

![The example figure in the Deuteranopia preview: the green and magenta channels shift to olive and blue, while the badge at the top says the preview is on](images/vision-preview.jpg)

### Preferences

**Preferences** (the sliders button at the right of the menu bar, **File ▸ Preferences…**, or Ctrl+,) opens a window above the canvas and the panels. Changes apply at once.

![The Preferences window: the Snapping, Text and Units sections, each preference with its This project only box](images/preferences.png)

| Section | Preference | Default |
|---|---|---|
| Snapping | Snap while dragging | On |
| | Snap to the page; snap to other objects | On; on |
| | Snap these edges: left, centre (the vertical centre line), right, top, middle (the horizontal centre line), bottom. Left, centre and right line up horizontally; top, middle and bottom vertically. Tick only *Top*, for example, to align tops and nothing else. | All |
| | Snap distance, in pixels on screen (the same at every zoom) | 8 |
| | Show snap guides | On |
| | Snap to guides (the guides, and the margin and column guides) | On |
| | Snap to equal spacing (the same gap as two other objects, or centred between neighbours) | On |
| Text | Default font, size (document px) and colour of new text boxes; **Snap when resizing** (also in the Text panel) | Liberation Sans, 24, black; on |
| Rulers and guides | Show rulers; show guides | On; on |
| Units | Size units: **mm and pt** (positions and sizes in mm; stroke, outline and border widths, scale bar thickness and label gap, and font sizes in pt, at the document's DPI) or **Document px** | mm and pt |
| Context menu | The items of the [right-click menu](#the-right-click-menu), one tick each. Kept in this browser only (no *This project only*); **Reset to default** on the row | Image info, Modify points, Adjust crop, display settings, Replace image, Lock position, order, Group, Crop to shape, Copy, Paste, Copy for other software |

**Global and per-project values.**
- **Global:** a preference is saved in this browser and used by every project.
- **This project only:** tick it on a row to give the open project its own value.
  - It overrides the global preference in this project only, is saved with the project, and follows undo and redo.
  - The row shows the global value beside it. Untick it to go back to the global value.
  - The context menu's items are global only.
- **Reset global preferences** sets every global value back to its default; values of the open project are kept.

## 21. Keyboard shortcuts

Press **?** (or choose **View ▸ Keyboard shortcuts…**) for the full list, by menu, with the mouse gestures. Every menu item shows its shortcut, and the [right-click menu](#the-right-click-menu) shows the same ones. On a Mac, Ctrl is ⌘.

**Command palette.** **Ctrl+K** (or **View ▸ Command palette…**) lists every command with its menu and its shortcut.
- **Finding a command:** type part of its name, of its menu, or the shortcut itself (such as `ctrl+]`).
- **Running it:** choose with ↑ and ↓ and press Enter; Esc closes the palette.
- **Commands that cannot run now** (nothing they apply to is selected, or no figure is open) are listed greyed out, after the others.

The palette, the shortcut sheet, the menus and the shortcuts all come from one list of actions, so they always agree.

![Recording: Ctrl+K opens the command palette; typing "quick" finds Quick figure…; Enter opens its dialog](images/command-palette.gif)

**Moving around the interface.**

- **Toolbars** (the tool rail, the bar above the canvas, the selection bar): Tab reaches each control. The arrow keys (↑ ↓ in the tool rail, ← → in the others), Home and End move between the buttons of the toolbar you are in.
- **Inspector tabs**: ← → (Home, End) switch between Properties, Layers and History.
- **Dialogs**: the keyboard stays in an open dialog. Tab and Shift+Tab go round its controls, and when it closes, the keyboard goes back to where it was. Screen readers announce each dialog with its title.

**Moving from object to object.** Click the canvas (or reach it with Tab). **Tab** then selects the next object and **Shift+Tab** the previous one, in the Layers panel's order (front first), and brings it into view. After the last object, Tab leaves the canvas, as usual.

| Keys | Action |
|---|---|
| Ctrl+K | Command palette |
| ? | This list of shortcuts |
| `V` | Select tool |
| `H` | Hand tool (drag to scroll the page) |
| Space+drag, or a drag with the middle button | Scroll the page, with any tool (Space: the Hand while it is held) |
| `C` | Crop tool |
| `T` | Text tool |
| `S` | Scale bar tool |
| `R` | Shape tool |
| `P` | Pen / Path tool |
| `B` | Freehand tool |
| `I` | Inset tool |
| `L` | Panel label tool |
| `A` | Annotate tool (arrows, markers, ROIs, linked labels) |
| Ctrl+S | Save project |
| Ctrl+Shift+S | Save as… |
| Ctrl+E | Export… (the Export dialog) |
| Ctrl+, | Preferences (also while typing in a field) |
| Ctrl+Z | Undo |
| Ctrl+Y or Ctrl+Shift+Z | Redo |
| Ctrl+C / Ctrl+V | Copy / paste (Ctrl+V also pastes a picture or a plot copied in another application) |
| Ctrl+D | Duplicate |
| Delete or Backspace | Delete the selection (locked objects are kept) |
| Ctrl+A | Select every object of the page in view (not the locked or hidden ones) |
| Tab / Shift+Tab (the canvas focused) | Select the next / previous object |
| Ctrl+Shift+C | Copy for other software |
| Ctrl+] / Ctrl+[ | Bring forward / send backward one step |
| Ctrl+Shift+] / Ctrl+Shift+[ | Bring to front / send to back |
| Ctrl+G / Ctrl+Shift+G | Group / ungroup |
| `+` / `-` | Zoom in / out (around the selection) |
| Ctrl+1 or `0` | Zoom to 100 % |
| Ctrl+0 | Fit the page in view |
| Shift+2 | Fit the selection in the view |
| Shift+1 | Fit all: the pages and every object in view |
| Ctrl + mouse wheel | Zoom around the selection or the cursor |
| Shift+V | The next colour-vision preview (Normal, deuteranopia, protanopia, tritanopia, grey-scale) |
| Arrow keys / Shift+arrows | Nudge by 1 px / 10 px |
| Alt (while dragging) | Move without snapping |
| Shift (while drawing) | Square / circle; 45° for paths and rotation |
| Ctrl (while dragging a selection rectangle) | Select only what is entirely inside it |
| Menu key or Shift+F10 | The [right-click menu](#the-right-click-menu) of the selection (or of the page) |
| Ctrl (Pen tool) | Snap to nodes and object edges |
| Alt (editing nodes) | Break a smooth node's handles |
| Enter / Escape (Pen tool) | Finish / cancel the path |
| Alt+← / Alt+→ (on a panel's title) | Keep the panel open on the left / at the top of Properties |
| Alt+↑ / Alt+↓ / Alt+Backspace (on a panel's title) | Move it up or down its side / put it back |
| ← → ↓ Enter Esc (in the menu bar) | Move between the menus, open one, choose, close |

Shortcuts do nothing while you type in a field (Ctrl+, aside), and a browser may keep a few for itself (Ctrl+1 switches to the first tab in some setups): the menu items and `0` do the same.

## 22. Tips and troubleshooting

- **A stack opens as many channels.** The file has no ImageJ hyperstack header (or its header does not match the number of pages). **Image info** shows the header and says when it does not match. In Fiji, use *Image ▸ Hyperstacks ▸ Stack to Hyperstack* and save as TIFF.
- **Checking what was read from a file.** Select the image and click **Image info** in the Channels panel. For more detail:
  - open FluoForge with `?debug=1` at the end of the address, or run `localStorage.fluoforgeDebug = '1'` in the browser console and reload;
  - the TIFF reader then prints everything it decodes to the console. Importing is silent otherwise.
- **No scale bar can be added.** The image has no pixel size. Type it in the Channels panel (**Pixel size (µm/px)**).
- **Comparing conditions.** Link the panels as a [comparison group](#comparison-groups), or select all panels of one channel and set the same *min / max*: the multi-image edit copies only the value you change.
- **PDF text looks different.** Only the Liberation fonts are embedded in PDF; switch labels to Liberation Sans, Serif or Mono.
- **Large images feel slow.** Both measures below are for the screen only: exports and **Copy out** draw everything from the full data.
  - The editor shows a reduced preview above 2048 px; exports still use the full resolution.
  - On large or multi-page figures, the canvas draws only what is in view (and a little around it).
  - Zoomed out, an image shown at half its preview's size or less is drawn from a smaller copy of the preview, made once.
- **"needs about … of memory" when importing.** FluoForge estimates the memory an image needs and asks before opening one that would exceed what the browser seems to have left. Opening it anyway may crash the tab: save first, or close other tabs.
  - The estimate is width × height × planes × bytes per sample.
  - For a Z stack or time series, it counts at most what its cache keeps: 256 MB, or one frame of every channel if larger.
- **"The image … inside this project is damaged".** Every image in a project is stored with a checksum, and this one no longer matches: the project file was damaged, for example by an incomplete copy. Open an earlier copy of the project.
- **A file cannot be imported.** The message says why, for example "is not a TIFF file" or "is damaged or incomplete" (often a file that was not fully copied or downloaded). Nothing is added to the figure. For a microscope format (CZI, LIF, ND2, ...), a BigTIFF or a sample type FluoForge does not read (such as 16-bit float), the message links to the Fiji conversion macro (see [Converting microscope files](#converting-microscope-files)).
- **"Unexpected error" message.** Something went wrong inside FluoForge. The figure stays editable; save it, then use **Copy details** and paste the report into a bug report. **Dismiss** or Escape closes the message.
- **"Update available, reload" in the top bar.** A new version has been downloaded; press the button to use it (see [Installing and working offline](#installing-and-working-offline)). To stop FluoForge working offline, remove the site's data in the browser settings, or uninstall the app from its window menu.
- **Lost work.** Reopen FluoForge in the same browser: a recovery prompt appears if a draft newer than your last save exists. Save projects regularly anyway: browser storage can be cleared.
