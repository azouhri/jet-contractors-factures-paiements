import os
import sys
import logging
from django.core.management.base import BaseCommand, CommandError
from django.conf import settings
from django.utils import timezone

from core.management.commands.send_daily_summary_email import Command as EmailCommand

logger = logging.getLogger(__name__)

class Command(BaseCommand):
    help = 'Utility to control the email scheduler and generate emails without sending them'
    
    def add_arguments(self, parser):
        parser.add_argument('action', type=str, choices=['status', 'time', 'generate'], 
                          help='Action to perform: status, time or generate')
        
        parser.add_argument('--output', type=str, default='email_preview',
                          help='Output filename prefix when generating email (without extension)')
    
    def handle(self, *args, **options):
        action = options['action']
        
        if action == 'status':
            self._check_status()
        elif action == 'time':
            self._show_next_time()
        elif action == 'generate':
            self._generate_email(options['output'])
    
    def _check_status(self):
        """Check if the email scheduler is enabled"""
        is_enabled = getattr(settings, 'DAILY_EMAIL_ENABLED', False)
        status = "enabled" if is_enabled else "disabled"
        self.stdout.write(f"Daily email scheduler is {status}")
    
    def _show_next_time(self):
        """Show when the next email will be sent"""
        hour = getattr(settings, 'DAILY_EMAIL_HOUR', 18)
        minute = getattr(settings, 'DAILY_EMAIL_MINUTE', 0)
        
        now = timezone.localtime()
        next_run = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        
        # If the scheduled time has already passed today, the next run is tomorrow
        if now >= next_run:
            next_run = next_run + timezone.timedelta(days=1)
        
        # Format the time nicely
        next_run_str = next_run.strftime('%Y-%m-%d %H:%M:%S')
        time_diff = next_run - now
        hours, remainder = divmod(time_diff.seconds, 3600)
        minutes, seconds = divmod(remainder, 60)
        
        self.stdout.write(f"Next email will be sent at: {next_run_str}")
        self.stdout.write(f"Time remaining: {time_diff.days} days, {hours} hours, {minutes} minutes")
    
    def _generate_email(self, output_prefix):
        """Generate the email content and save to files without sending"""
        try:
            # Create an instance of the EmailCommand
            email_cmd = EmailCommand()
            
            # Get the email content
            today = timezone.now().date()
            html_file = f"{output_prefix}.html"
            md_file = f"{output_prefix}.md"
            
            # Call the email generation methods
            email_data = email_cmd.prepare_email_data()
            md_content = email_cmd.generate_markdown_content(**email_data)
            html_content = email_cmd.convert_markdown_to_html(md_content)
            
            # Write the content to files
            with open(md_file, 'w', encoding='utf-8') as f:
                f.write(md_content)
            
            with open(html_file, 'w', encoding='utf-8') as f:
                f.write(html_content)
                
            self.stdout.write(self.style.SUCCESS(
                f"Email content generated and saved to:\n"
                f"- Markdown: {os.path.abspath(md_file)}\n"
                f"- HTML: {os.path.abspath(html_file)}"
            ))
            
        except Exception as e:
            logger.error(f"Failed to generate email: {e}", exc_info=True)
            raise CommandError(f"Failed to generate email: {e}") 