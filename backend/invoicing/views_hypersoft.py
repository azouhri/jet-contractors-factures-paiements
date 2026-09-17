"""
API of the "Import Hypersoft" page (accountants and administrators).

    GET  /api/invoicing/hypersoft-sync/                 configuration + last runs
    POST /api/invoicing/hypersoft-sync/analyser/        {"chemin": "...", "comptabilite_seulement": false}
                                                        copy the folder, then analyse
    GET  /api/invoicing/hypersoft-sync/<id>/            one run (polled while running)
    POST /api/invoicing/hypersoft-sync/<id>/importer/   import what the analysis <id> showed
    GET  /api/invoicing/hypersoft-sync/<id>/rapport/    Excel report of the run

Runs execute in a background thread: reading a Hypersoft folder takes longer than a web
request may last. Only one run at a time.
"""

import logging
import os
import threading
import traceback
from datetime import timedelta

from django.conf import settings
from django.db import close_old_connections
from django.http import FileResponse
from django.utils import timezone
from rest_framework import permissions, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from .models import HypersoftSync
from .permissions import is_in_group
from .utils import hypersoft_sync as sync

logger = logging.getLogger(__name__)

STALE_AFTER = timedelta(hours=2)
ANALYSIS_VALID_FOR = timedelta(hours=24)


class CanSyncHypersoft(permissions.BasePermission):
    message = "Réservé aux comptables et aux administrateurs."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and
                    (user.is_superuser or user.is_staff or is_in_group(user, 'accountant')))


class HypersoftSyncSerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField()
    has_report = serializers.SerializerMethodField()
    imported = serializers.SerializerMethodField()

    class Meta:
        model = HypersoftSync
        fields = ['id', 'kind', 'status', 'source_path', 'accounting_only', 'folder', 'step', 'message', 'summary',
                  'analysis', 'created_by_name', 'created_at', 'finished_at', 'has_report', 'imported']

    def get_created_by_name(self, obj):
        user = obj.created_by
        return (getattr(user, 'name', '') or user.email) if user else ''

    def get_has_report(self, obj):
        return bool(obj.report_file) and os.path.isfile(obj.report_file)

    def get_imported(self, obj):
        return obj.kind == 'analyse' and obj.imports.filter(status__in=('running', 'done')).exists()


def _set(run_id, **values):
    HypersoftSync.objects.filter(pk=run_id).update(**values)


def _report_path(run):
    os.makedirs(settings.HYPERSOFT_EXTRACT_DIR, exist_ok=True)
    stamp = timezone.localtime(run.created_at).strftime('%Y%m%d_%H%M')
    label = 'analyse' if run.kind == 'analyse' else 'import'
    return os.path.join(settings.HYPERSOFT_EXTRACT_DIR, f"synchro_{run.folder or 'hypersoft'}_{stamp}_{label}.xlsx")


def _run(run_id, source=None):
    """Background thread body."""
    close_old_connections()
    try:
        run = HypersoftSync.objects.select_related('created_by').get(pk=run_id)
        if run.kind == 'analyse':
            _set(run_id, step="Copie du dossier Hypersoft")
            folder = sync.copy_to_work(source)
            _set(run_id, folder=os.path.basename(folder), folder_signature=sync.folder_signature(folder))
        else:
            folder = sync.current_work_folder()
            if folder is None or os.path.basename(folder) != run.analysis.folder or \
                    sync.folder_signature(folder) != run.analysis.folder_signature:
                raise sync.SyncError("Le dossier a changé depuis l'analyse : relancer l'analyse.")
            _set(run_id, folder=os.path.basename(folder))
        run.refresh_from_db()
        _set(run_id, step="Lecture d'Hypersoft et comparaison" if run.kind == 'analyse' else "Import en cours")
        report = _report_path(run)
        result = sync.synchronise(folder, run.created_by, execute=(run.kind == 'import'), report_path=report,
                                  accounting_only=run.accounting_only)
        _set(run_id, status='done', step='', summary=result.as_summary(), report_file=report,
             finished_at=timezone.now(),
             message="Analyse terminée : rien n'a été enregistré." if run.kind == 'analyse' else "Import terminé.")
    except sync.SyncError as exc:
        _set(run_id, status='failed', step='', message=str(exc), finished_at=timezone.now())
    except Exception as exc:  # noqa: BLE001 - reported to the user, details in the log
        logger.error("Hypersoft sync %s failed:\n%s", run_id, traceback.format_exc())
        _set(run_id, status='failed', step='', message=f"Erreur inattendue : {exc}", finished_at=timezone.now())
    finally:
        close_old_connections()


def _start(run, source=None):
    thread = threading.Thread(target=_run, args=(run.pk, source), name=f"hypersoft-sync-{run.pk}", daemon=True)
    thread.start()


class HypersoftSyncViewSet(viewsets.ViewSet):
    permission_classes = [CanSyncHypersoft]

    def _busy(self):
        HypersoftSync.objects.filter(status='running', created_at__lt=timezone.now() - STALE_AFTER).update(
            status='failed', step='', message="Interrompu (redémarrage de l'application ?)", finished_at=timezone.now())
        return HypersoftSync.objects.filter(status='running').exists()

    def list(self, request):
        self._busy()
        current = sync.current_work_folder()
        runs = HypersoftSync.objects.select_related('created_by')[:15]
        return Response({
            'config': {
                'source_configured': sync.source_configured(),
                'source_dir': settings.HYPERSOFT_SOURCE_HOST_DIR,
                'folders': sync.list_source_folders() if sync.source_configured() else [],
                'current_folder': os.path.basename(current) if current else None,
            },
            'runs': HypersoftSyncSerializer(runs, many=True).data,
        })

    def retrieve(self, request, pk=None):
        run = HypersoftSync.objects.filter(pk=pk).select_related('created_by').first()
        if run is None:
            return Response({'error': 'Introuvable'}, status=status.HTTP_404_NOT_FOUND)
        return Response(HypersoftSyncSerializer(run).data)

    @action(detail=False, methods=['post'])
    def analyser(self, request):
        if self._busy():
            return Response({'error': "Une analyse ou un import est déjà en cours."}, status=status.HTTP_409_CONFLICT)
        path = request.data.get('chemin', '')
        accounting_only = str(request.data.get('comptabilite_seulement', '')).lower() in ('1', 'true', 'oui', 'on')
        try:
            source = sync.resolve_source(path)
        except sync.SyncError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        run = HypersoftSync.objects.create(kind='analyse', source_path=path.strip(), created_by=request.user,
                                           folder=os.path.basename(source), step="En attente",
                                           accounting_only=accounting_only)
        _start(run, source)
        return Response(HypersoftSyncSerializer(run).data, status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=['post'])
    def importer(self, request, pk=None):
        analysis = HypersoftSync.objects.filter(pk=pk, kind='analyse').first()
        if analysis is None:
            return Response({'error': 'Analyse introuvable'}, status=status.HTTP_404_NOT_FOUND)
        if analysis.status != 'done':
            return Response({'error': "L'analyse n'est pas terminée."}, status=status.HTTP_400_BAD_REQUEST)
        if analysis.created_at < timezone.now() - ANALYSIS_VALID_FOR:
            return Response({'error': "Analyse trop ancienne : la relancer."}, status=status.HTTP_400_BAD_REQUEST)
        latest = HypersoftSync.objects.filter(kind='analyse').first()
        if latest is None or latest.pk != analysis.pk:
            return Response({'error': "Une analyse plus récente existe : importer celle-ci."},
                            status=status.HTTP_400_BAD_REQUEST)
        if analysis.imports.filter(status__in=('running', 'done')).exists():
            return Response({'error': "Cette analyse a déjà été importée."}, status=status.HTTP_400_BAD_REQUEST)
        if self._busy():
            return Response({'error': "Une analyse ou un import est déjà en cours."}, status=status.HTTP_409_CONFLICT)
        run = HypersoftSync.objects.create(kind='import', source_path=analysis.source_path, analysis=analysis,
                                           accounting_only=analysis.accounting_only,
                                           folder=analysis.folder, created_by=request.user, step="En attente")
        _start(run)
        return Response(HypersoftSyncSerializer(run).data, status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=['get'])
    def rapport(self, request, pk=None):
        run = HypersoftSync.objects.filter(pk=pk).first()
        if run is None or not run.report_file or not os.path.isfile(run.report_file):
            return Response({'error': 'Rapport indisponible'}, status=status.HTTP_404_NOT_FOUND)
        return FileResponse(open(run.report_file, 'rb'), as_attachment=True,
                            filename=os.path.basename(run.report_file))
