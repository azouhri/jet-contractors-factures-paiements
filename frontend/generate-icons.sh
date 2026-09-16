#!/bin/bash
# Script to generate PWA icons from logo.png
# Requires ImageMagick to be installed

echo "Generating PWA icons from logo.png..."

# Create icons directory if it doesn't exist
mkdir -p public/icons

# Check if logo.png exists
if [ ! -f "public/logo.png" ]; then
    echo "Error: public/logo.png not found!"
    echo "Please place your logo.png in the public directory."
    exit 1
fi

# Generate icons in different sizes
sizes=(72 96 128 144 152 192 384 512)

for size in "${sizes[@]}"
do
    echo "Generating ${size}x${size} icon..."
    convert public/logo.png -resize ${size}x${size} public/icons/icon-${size}x${size}.png
done

echo "Icon generation complete!"
echo "Icons created in public/icons/"
