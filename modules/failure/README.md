# Pillar Failure Prediction — GitHub Pages app

This is a browser-based version of the Jupyter Notebook. GitHub Pages serves these static files; CSV parsing, regression analysis, graphing, and report generation run in the visitor's browser. The CSV is not uploaded to a server.

## Publish on GitHub Pages

1. Create a new GitHub repository.
2. Extract this ZIP on your computer.
3. Upload the **contents** of the extracted folder to the repository root. Keep `index.html`, `app.js`, `styles.css`, `.nojekyll`, and the `assets` folder together at the root level.
4. Commit the uploaded files.
5. In the repository, open **Settings → Pages**.
6. Under **Build and deployment**, select **Deploy from a branch**, choose the `main` branch and `/(root)`, then save.
7. After deployment completes, open the Pages URL shown in Settings.

## CSV format

The CSV must contain `ID`, `Date`, and `Rate` columns. Dates must be written as `dd-mm-yyyy`; rates must be numeric. Each `ID` and `Date` pair must be unique. Rows with zero or negative rates are excluded from fitting and listed in the report count. Each pillar needs at least two positive-rate observations on distinct dates for a fitted trend.

The app fits a straight line to `1 / Rate` versus elapsed days from the first positive-rate observation. A slope greater than or equal to zero is classified as **Safe**; a negative slope is classified as **Unsafe**. It also computes R² and the fitted line's zero-crossing date when applicable.

## Controls and exports

- **Select file** loads a local CSV into the browser.
- **Run** validates the data, fits each pillar, and displays its graph. Use the Pillar menu to switch graphs.
- **Save Graph as JPEG** saves the currently selected graph.
- **Export Safe Graphs** and **Export Unsafe Graphs** create Word documents with two graphs per row.
- **Export Report** creates a formatted Excel workbook with the prediction results.

Current Chrome and Edge on the secure GitHub Pages URL support the native Save As dialog. Other browsers use their normal file-download behavior. The Excel and Word export libraries load from public CDNs, so export requires an internet connection.

## Repository contents

- `index.html`: page structure and library references.
- `styles.css`: responsive page, title, logos, buttons, and graph panel design.
- `app.js`: CSV validation, regression, graph drawing, and exports.
- `assets/`: the supplied Tata Steel and Tata Group logo images.
- `.nojekyll`: serves the static files directly through GitHub Pages.
