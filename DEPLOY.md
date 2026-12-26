# Deploy (Netlify Drop)

1. Clean and build (PowerShell, in the project folder)
   powershell -ExecutionPolicy Bypass -File scripts\clean-for-deploy.ps1
   npm run build
   -> a "dist" folder is created (about 40 MB)
2. Check the build locally
   npm run preview
3. Open https://app.netlify.com/drop, sign up / log in (GitHub account is fine)
4. Drag the "dist" folder onto the page -> you get a https://....netlify.app address
5. Site configuration > Change site name -> e.g. young-gyun-park.netlify.app
6. To update later: build again and drag the new "dist" folder onto
   your site's Deploys page (bottom drop zone)
