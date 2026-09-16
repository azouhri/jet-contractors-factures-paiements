@echo off
REM Script to generate PWA icons from logo.png
REM This is a Windows version - requires manual icon generation or online tools

echo.
echo ========================================
echo  PWA Icon Generator for Windows
echo ========================================
echo.

REM Check if logo.png exists
if not exist "public\logo.png" (
    echo [ERROR] public\logo.png not found!
    echo Please place your logo.png in the public directory.
    echo.
    pause
    exit /b 1
)

echo [INFO] Logo file found: public\logo.png
echo.
echo To generate PWA icons, you have two options:
echo.
echo Option 1: Use Online Tool (Recommended)
echo ----------------------------------------
echo 1. Visit: https://www.pwabuilder.com/imageGenerator
echo 2. Upload your public\logo.png
echo 3. Download the generated icons
echo 4. Extract to public\icons\ folder
echo.
echo Option 2: Use ImageMagick (if installed)
echo ----------------------------------------
echo 1. Install ImageMagick: https://imagemagick.org/script/download.php
echo 2. Run the following commands:
echo.
echo    magick public\logo.png -resize 72x72 public\icons\icon-72x72.png
echo    magick public\logo.png -resize 96x96 public\icons\icon-96x96.png
echo    magick public\logo.png -resize 128x128 public\icons\icon-128x128.png
echo    magick public\logo.png -resize 144x144 public\icons\icon-144x144.png
echo    magick public\logo.png -resize 152x152 public\icons\icon-152x152.png
echo    magick public\logo.png -resize 192x192 public\icons\icon-192x192.png
echo    magick public\logo.png -resize 384x384 public\icons\icon-384x384.png
echo    magick public\logo.png -resize 512x512 public\icons\icon-512x512.png
echo.
echo Required icon sizes:
echo - icon-72x72.png
echo - icon-96x96.png
echo - icon-128x128.png
echo - icon-144x144.png
echo - icon-152x152.png
echo - icon-192x192.png
echo - icon-384x384.png
echo - icon-512x512.png
echo.
echo All icons should be placed in: public\icons\
echo.

REM Create icons directory if it doesn't exist
if not exist "public\icons" (
    mkdir public\icons
    echo [INFO] Created public\icons\ directory
)

echo.
pause
