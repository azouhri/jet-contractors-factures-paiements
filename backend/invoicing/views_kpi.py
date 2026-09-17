"""
Management KPI endpoints (administrators and managers). Calculations in kpi.py.

    GET   /api/invoicing/kpi/<section>/        tresorerie, prevision, clients, avances-fournisseurs,
                                               fiscalite, chantiers, resultats, fournisseurs, dettes,
                                               qualite, workflow
    GET   /api/invoicing/kpi/chantiers/<code>/ accounts of one site
    PATCH /api/invoicing/kpi/fiscalite/<code>/ deadline day of an obligation (administrators)
"""

from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from . import kpi
from .models import TaxObligation
from .permissions import IsAdminRole, IsManagementViewer

SECTIONS = {
    'tresorerie': lambda folder: kpi.treasury(folder),
    'prevision': lambda folder: kpi.forecast(folder),
    'clients': lambda folder: kpi.customers_kpi(folder),
    'avances-fournisseurs': lambda folder: kpi.supplier_advances(folder),
    'fiscalite': lambda folder: kpi.taxes(folder),
    'chantiers': lambda folder: kpi.sites(folder),
    'resultats': lambda folder: kpi.results(folder),
    'fournisseurs': lambda folder: kpi.suppliers_kpi(folder),
    'dettes': lambda folder: kpi.debts(folder),
    'qualite': lambda folder: kpi.data_quality(),
    'workflow': lambda folder: kpi.workflow(),
}


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsManagementViewer])
def kpi_section(request, section):
    builder = SECTIONS.get(section)
    if builder is None:
        return Response({'error': 'Section inconnue'}, status=status.HTTP_404_NOT_FOUND)
    return Response(builder(kpi.current_folder()))


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsManagementViewer])
def kpi_site_detail(request, code):
    folder = kpi.current_folder()
    if folder is None:
        return Response({'site': code, 'accounts': []})
    return Response(kpi.site_detail(folder, '' if code == '-' else code))


@api_view(['PATCH'])
@permission_classes([IsAuthenticated, IsAdminRole])
def kpi_tax_deadline(request, code):
    obligation = TaxObligation.objects.filter(pk=code).first()
    if obligation is None:
        return Response({'error': 'Obligation inconnue'}, status=status.HTTP_404_NOT_FOUND)
    try:
        day = int(request.data.get('deadline_day'))
    except (TypeError, ValueError):
        day = 0
    if not 1 <= day <= 31:
        return Response({'error': "Le jour d'échéance doit être compris entre 1 et 31."},
                        status=status.HTTP_400_BAD_REQUEST)
    obligation.deadline_day = day
    obligation.save(update_fields=['deadline_day'])
    return Response({'code': obligation.code, 'deadline_day': day})
