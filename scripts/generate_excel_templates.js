const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');

// Define paths
const csvDir = path.join(__dirname, '../import_templates');
const outputDir = path.join(__dirname, '../public/media/templates');

// Ensure output directory exists
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// Get all CSV files
const csvFiles = fs.readdirSync(csvDir).filter((file) => file.endsWith('.csv'));

// Convert each CSV to Excel
csvFiles.forEach((csvFile) => {
  try {
    console.log(`Converting ${csvFile} to Excel...`);

    // Read CSV file
    const csvPath = path.join(csvDir, csvFile);
    const csvData = fs.readFileSync(csvPath, 'utf8');

    // Parse CSV data
    const rows = csvData.split('\n').filter((row) => row.trim().length > 0);
    const data = rows.map((row) => row.split(','));

    // Create a worksheet
    const worksheet = xlsx.utils.aoa_to_sheet(data);

    // Create a workbook
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Template');

    // Write to file
    const excelFilename = csvFile.replace('.csv', '.xlsx');
    const excelPath = path.join(outputDir, excelFilename);
    xlsx.writeFile(workbook, excelPath);

    console.log(`Created ${excelPath}`);
  } catch (error) {
    console.error(`Error converting ${csvFile}:`, error);
  }
});

console.log('Template conversion complete!');
