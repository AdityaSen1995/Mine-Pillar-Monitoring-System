# Mine Pillar Monitoring System — combined GitHub Pages app

This repository combines the MPMS movement-trend dashboard and the PFPS failure-prediction dashboard. It is a static browser app: GitHub Pages serves the files, and each module runs in the browser without a Python server.

## Publish on GitHub Pages

1. Create a new GitHub repository.
2. Extract this ZIP file.
3. Upload the extracted contents to the **repository root**. Keep `index.html`, `app.js`, `styles.css`, `.nojekyll`, `assets`, and `modules` together at the root level.
4. Commit the files.
5. In the repository, open **Settings → Pages**.
6. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/(root)`, and save.
7. After deployment completes, open the Pages URL shown in Settings.

## Modules

- **Movement Trend Analysis** is selected by default and opens MPMS.
- **Pillar Failure Prediction Analysis** opens PFPS.

The common page header, logos, outer border, and module switcher are shared. Both dashboards are mounted in the same top-level document; switching modules hides one interface and shows the other. This lets the export buttons call the browser save picker directly. CSV processing remains local to the browser. MPMS map tiles and required third-party libraries need an internet connection.

On supported browsers such as Chrome and Edge, export buttons open the native Save As picker. Other browsers use the standard download behavior.

## Files

- `index.html`, `styles.css`, `app.js`: shared branded shell and module switcher. The module-specific `combined.css` files scope each dashboard style to its section.
- `modules/movement/`: MPMS application and assets.
- `modules/failure/`: PFPS application and assets.
- `assets/`: shared Tata Group and Tata Steel logos used in the header.
- `.nojekyll`: asks GitHub Pages to serve the static files directly.
