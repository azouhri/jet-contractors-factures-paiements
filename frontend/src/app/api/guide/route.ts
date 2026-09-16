import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  try {
    // Get the guide content from the markdown file
    const guidePath = path.join(
      process.cwd(),
      '..',
      'docs',
      'GUIDE_UTILISATEUR_JETCONTROL.md'
    );

    // Ensure the file exists
    if (!fs.existsSync(guidePath)) {
      return NextResponse.json(
        { error: 'Guide file not found' },
        { status: 404 }
      );
    }

    // Read the file content
    const content = fs.readFileSync(guidePath, 'utf8');

    // Return the content
    return NextResponse.json({ content });
  } catch (error) {
    console.error('Error reading guide file:', error);
    return NextResponse.json(
      { error: 'Failed to read guide file' },
      { status: 500 }
    );
  }
}
