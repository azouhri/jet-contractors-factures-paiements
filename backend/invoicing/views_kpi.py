"""
Management KPI endpoints (administrators and managers). Calculations in kpi.py.

    GET   /api/invoicing/kpi/annees/           years available for the year filter
    GET   /api/invoicing/kpi/<section>/        tresorerie, prevision, clients, avances-fournisseurs,
                                               fiscalite, chantiers, resultats, fournisseurs, dettes,
                                               qualite, workflow
    GET   /api/invoicing/kpi/chantiers/<code>/ accounts of one site

`?year=2025` = the 2025 folder; no year (or "all") = all years (see kpi.py).
    PATCH /api/invoicing/kpi/fiscalite/<code>/ deadline day of an obligation (administrators)
"""

from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from . import dashboard_metrics as dm
from . import kpi
from .models import TaxObligation
from .permissions import IsAdminRole, IsManagementViewer

# builder(folder, year): year None = all years, folder = the most recent one
SECTIONS = {
    'tresorerie': lambda folder, year: kpi.treasury(folder),
    'prevision': lambda folder, year: kpi.forecast(kpi.current_folder()),   # always from today
    'clients': lambda folder, year: kpi.customers_kpi(folder),
    'avances-fournisseurs': lambda folder, year: kpi.supplier_advances(folder),
    'fiscalite': lambda folder, year: kpi.taxes(folder),
    'chantiers': lambda folder, year: kpi.sites(folder, all_years=year is None),
    'resultats': lambda folder, year: kpi.results(folder) if year else kpi.results_by_year(),
    'fournisseurs': lambda folder, year: kpi.suppliers_kpi(folder, all_years=year is None),
    'dettes': lambda folder, year: kpi.debts(folder),
    'qualite': lambda folder, year: kpi.data_quality(),
    'workflow': lambda folder, year: kpi.workflow(year),
}


def _scope(request):
    year = dm.parse_year(request.query_params.get('year'))
    return year, (kpi.folder_for_year(year) if year else kpi.current_folder())


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsManagementViewer])
def kpi_years(request):
    return Response({'years': dm.available_years(),
                     'folderYears': sorted({f.fiscal_year for f in kpi.all_folders()}, reverse=True)})


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsManagementViewer])
def kpi_section(request, section):
    builder = SECTIONS.get(section)
    if builder is None:
        return Response({'error': 'Section inconnue'}, status=status.HTTP_404_NOT_FOUND)
    year, folder = _scope(request)
    data = builder(folder, year)
    as_of = data.get('asOf') if isinstance(data, dict) else None
    if as_of is not None and section != 'prevision':
        as_of['year'] = year
        as_of['allYears'] = year is None
    return Response(data)


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsManagementViewer])
def kpi_site_detail(request, code):
    year, folder = _scope(request)
    if folder is None:
        return Response({'site': code, 'accounts': []})
    return Response(kpi.site_detail(folder, '' if code == '-' else code, all_years=year is None))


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
