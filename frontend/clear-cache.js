// Simple script to clear Next.js cache and rebuild
const fs = require('fs');
const { execSync } = require('child_process');
const path = require('path');

console.log('Clearing Next.js cache...');

// Delete .next directory
try {
  if (fs.existsSync(path.join(__dirname, '.next'))) {
    // On Windows, we need to handle permissions differently
    if (process.platform === 'win32') {
      execSync('rmdir /s /q .next', { stdio: 'inherit' });
    } else {
      execSync('rm -rf .next', { stdio: 'inherit' });
    }
    console.log('.next directory removed successfully');
  } else {
    console.log('.next directory does not exist, nothing to remove');
  }
} catch (err) {
  console.error('Error removing .next directory:', err);
}

// Rebuild the application
console.log('Rebuilding the application...');
try {
  execSync('npm run build', { stdio: 'inherit' });
  console.log('Build completed successfully');
} catch (err) {
  console.error('Error during build:', err);
  process.exit(1);
}

console.log(
  'Cache cleared and application rebuilt. Please restart your dev server with "npm run dev"'
);
