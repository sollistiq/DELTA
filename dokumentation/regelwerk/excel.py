#!/usr/bin/env python3
"""Delta · Regelwerk als Excel-Datei.

Liest app/regelwerk/regelwerk.json (erzeugt von auslesen.js) und schreibt app/regelwerk/Delta-Regelwerk.xlsx.
Delta bietet die Datei unter Verwaltung → Regelwerk zum Herunterladen an.
Aufruf aus dem Projektordner: python3 dokumentation/regelwerk/excel.py
"""
import json
import os

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo

HIER = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HIER, '..', '..', 'app', 'regelwerk')
QUELLE = os.path.join(APP, 'regelwerk.json')
ZIEL = os.path.join(APP, 'Delta-Regelwerk.xlsx')
ORT = 'Delta → Verwaltung → Regelwerk'

NAVY, BRONZE, SAND, HELL = '17253F', '795B42', 'F3ECE3', 'F7F5F1'
SCHRIFT = 'Arial'
F_TEXT = Font(name=SCHRIFT, size=10)
F_FETT = Font(name=SCHRIFT, size=10, bold=True)
F_KOPF = Font(name=SCHRIFT, size=10, bold=True, color='FFFFFF')
F_TITEL = Font(name=SCHRIFT, size=16, bold=True, color=NAVY)
F_UNTER = Font(name=SCHRIFT, size=11, bold=True, color=NAVY)
F_KLEIN = Font(name=SCHRIFT, size=9, color='5A6372')
OBEN = Alignment(vertical='top', wrap_text=True)
LINIE = Border(bottom=Side(style='thin', color='E3E6EB'))

j = json.load(open(QUELLE, encoding='utf-8'))
KENNUNG = 'Fassung ' + j['fassung']  # prüft auslesen.js --pruefen
ort = {q['ref']: q['ort'] for q in j['quellen']}
summe = {q['ref']: q['summe'] for q in j['quellen']}


def zahl(v):
    if v is None or v == '':
        return ''
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).replace('.', ',') if isinstance(v, float) else str(v)


def bereich(z):
    return '' if not z else zahl(z[0]) + ' bis ' + zahl(z[1])


def quellen(refs):
    return '\n'.join(ort.get(r, r) for r in refs or [])


wb = Workbook()


def blatt(name, kopf, zeilen, breiten, tab_name, hinweis=None):
    """Tabelle mit Kopfzeile, Filter, fixiertem Kopf und umbrechendem Text."""
    ws = wb.create_sheet(name)
    start = 1
    if hinweis:
        ws.cell(row=1, column=1, value=hinweis).font = F_KLEIN
        ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(kopf))
        ws.row_dimensions[1].height = 30
        ws.cell(row=1, column=1).alignment = OBEN
        start = 2
    for c, h in enumerate(kopf, 1):
        z = ws.cell(row=start, column=c, value=h)
        z.font, z.alignment = F_KOPF, Alignment(vertical='center', wrap_text=True)
        z.fill = PatternFill('solid', fgColor=NAVY)
    for r, zeile in enumerate(zeilen, start + 1):
        for c, v in enumerate(zeile, 1):
            z = ws.cell(row=r, column=c, value=v)
            z.font, z.alignment, z.border = F_TEXT, OBEN, LINIE
        ws.cell(row=r, column=1).font = F_FETT
    for c, b in enumerate(breiten, 1):
        ws.column_dimensions[get_column_letter(c)].width = b
    ende = start + max(len(zeilen), 1)
    ref = 'A%d:%s%d' % (start, get_column_letter(len(kopf)), ende)
    t = Table(displayName=tab_name, ref=ref)
    t.tableStyleInfo = TableStyleInfo(name='TableStyleLight1', showRowStripes=True)
    ws.add_table(t)
    ws.freeze_panes = ws.cell(row=start + 1, column=2)
    ws.sheet_view.zoomScale = 100
    return ws, start


# ---------------------------------------------------------------- Beurteilungsregeln
regeln = [[r['id'], r['bereich'], r['titel'], r['bedingung'], r['ergebnis'], r['gilt'], r['einstellbar'], r['datenbank'], r['hinweis'], quellen(r['quellen']),
           'automatisch aus dem Code' if r['auto'] else 'beschrieben in regeln.js'] for r in j['regeln']]
blatt('Beurteilungsregeln', ['ID', 'Bereich', 'Regel', 'Bedingung bzw. Schwelle', 'Ergebnis und Folge', 'Gilt für', 'Je Mandant einstellbar', 'Datenbank (Vorgabe)', 'Hinweis', 'Quelle im Code', 'Pflege'],
      regeln, [14, 22, 32, 52, 60, 24, 24, 22, 44, 44, 18], 'Beurteilungsregeln',
      'Regeln, nach denen Delta die Lage eines Mandanten einordnet. Ampeln und Segmente sind Prüfanlässe, keine Feststellungen. Schwellen der Frühwarnung sind Orientierungswerte und je Mandant einstellbar, soweit angegeben.')

# ---------------------------------------------------------------- Kennzahlen (Finanzkern)
kz = [[k['id'], k['name'], k['bereich'], k['formel'], k['einheit'], k['richtung'], bereich(k['ziel']), zahl(k['branche']), zahl(k['plan']), k['text'], k['reaktion']] for k in j['kennzahlen']]
blatt('Kennzahlen', ['ID', 'Kennzahl', 'Bereich', 'Formel', 'Einheit', 'Richtung', 'Zielbereich (Standard)', 'Branchenwert (Standard)', 'Plan', 'Erläuterung', 'Erste Reaktion'],
      kz, [9, 28, 22, 50, 9, 18, 14, 14, 14, 44, 44], 'Kennzahlen',
      'Kennzahlen des Finanzkerns für alle Branchenpakete. Zielbereich und Branchenwert sind Standardwerte (Fertigung Metall); Abweichungen je Paket stehen im Blatt „Paketwerte“. Ampel gegen Plan: siehe Regel KZ-AMPEL.')

# ---------------------------------------------------------------- Branchenkennzahlen
bk = []
for p in j['pakete']:
    for k in p['kennzahlen']:
        bk.append([k['id'], p['name'], k['name'], k['formel'], k['worte'], k['einheit'], k['richtung'], bereich(k['ziel']), zahl(k['branche']), zahl(k['planFest']), k['dimension'], k['text'], k['reaktion']])
blatt('Branchenkennzahlen', ['ID', 'Paket', 'Kennzahl', 'Formel (wie im Paket)', 'Formel in Worten', 'Einheit', 'Richtung', 'Zielbereich', 'Branchenwert', 'Plan fest', 'Auswertung je', 'Erläuterung', 'Erste Reaktion'],
      bk, [9, 20, 30, 46, 46, 10, 18, 12, 12, 10, 18, 44, 44], 'Branchenkennzahlen',
      'Formeln der Branchenpakete (app/assets/pakete.js). Namen in den Formeln: Datenreihe · b_… = BWA-Zeile · k… = Konto · MONATE, TAGE. Plan = dieselbe Formel auf Planwerten, sofern kein fester Plan angegeben ist.')

# ---------------------------------------------------------------- Formeln
fo = [[b['id'], 'BWA', b['name'], b['name'] + ' = ' + b['formel'], 'Währung', '', 'app/assets/data.js · SUMMEN'] for b in j['bwa']]
fo += [[f['id'], f['bereich'], f['name'], f['formel'], f['einheit'], f.get('hinweis', ''), quellen(f['quellen'])] for f in j['formeln']]
blatt('Formeln', ['ID', 'Bereich', 'Größe', 'Formel in Worten', 'Einheit', 'Hinweis', 'Quelle im Code'],
      fo, [14, 26, 34, 80, 10, 36, 44], 'Formeln',
      'Berechnungen hinter Frühwarnung, Finanzstatus, Liquiditätsvorschau, Stresstest, Kreditauflagen, Risikoinventar, Budgets, Obligo, Controlling-Report und BWA. Feste Werte in den Formeln stehen zusätzlich im Blatt „Annahmen“.')

# ---------------------------------------------------------------- Pakete
pk = []
for p in j['pakete']:
    for x in p['nichtAnwendbar']:
        pk.append([p['name'], 'Frühwarnung nicht anwendbar', x['name'], x['grund'], ', '.join(p['mandanten'])])
    for x in p['namen']:
        pk.append([p['name'], 'Andere Bezeichnung', x['standard'], 'heißt hier „' + x['name'] + '“', ', '.join(p['mandanten'])])
    if p['sammel']:
        pk.append([p['name'], 'Sammelkonten', 'Anteil größter Kunde', 'Partner, deren Name einen dieser Teile enthält, zählen zum Umsatz, aber nicht als Kunde: ' + ', '.join('„' + s + '“' for s in p['sammel']), ', '.join(p['mandanten'])])
    if not (p['nichtAnwendbar'] or p['namen'] or p['sammel']):
        pk.append([p['name'], 'Frühwarnung', 'alle Kennzahlen', 'alle Frühwarn-Kennzahlen anwendbar, keine Sammelkonten außer „(Sammel)“', ', '.join(p['mandanten'])])
    for z in p.get('bwa', []):
        pk.append([p['name'], z['art'], z['name'], z['inhalt'], ', '.join(p['mandanten'])])
blatt('Pakete', ['Paket', 'Art', 'Betrifft', 'Regel', 'Mustermandanten'], pk, [22, 26, 28, 90, 40], 'Pakete',
      'Regeln je Branchenpaket (app/assets/pakete.js, Abschnitte „risiko“ und „bwa“). Nicht anwendbare Kennzahlen zählen nicht für das Segment. „(Sammel)“ gilt in allen Paketen als Sammelkonto. Die BWA des Pakets verfeinert die Standard-BWA; Zeilen mit dem Namen einer Standardzeile haben denselben Wert (Regel BWA-PAKET).')

pw = []
for p in j['pakete']:
    for x in p['kzAbweichung']:
        std = next((k for k in j['kennzahlen'] if k['id'] == x['id']), {})
        pw.append([p['name'], x['id'], std.get('name', x['id']), x['name'], bereich(x['ziel']), zahl(x['branche']), zahl(x['plan']), x['reaktion']])
blatt('Paketwerte', ['Paket', 'ID', 'Kennzahl (Standard)', 'Bezeichnung im Paket', 'Zielbereich', 'Branchenwert', 'Plan fest', 'Erste Reaktion'], pw, [22, 9, 28, 30, 14, 14, 12, 60], 'Paketwerte',
      'Abweichende Zielbereiche, Branchenwerte, feste Planwerte und Bezeichnungen der Finanzkennzahlen je Branchenpaket. Leere Felder: Standard aus dem Blatt „Kennzahlen“.')

# ---------------------------------------------------------------- Kreditauflagen, Annahmen, Quellen, Änderungen
ka = [[c['mandant'], c['paket'], c['bank'], c['kennzahl'], c['richtung'] + ' ' + zahl(c['grenze']), c['takt'], c['quelle']] for c in j['kreditauflagen']]
blatt('Kreditauflagen', ['Mandant', 'Paket', 'Bank', 'Kennzahl', 'Grenze', 'Prüfung', 'Vertrag'], ka, [30, 20, 26, 36, 16, 16, 40], 'Kreditauflagen',
      'Kreditauflagen der Mustermandanten (Musterdaten aus app/assets/data.js). Beurteilung: Regel FW-COV, Berechnung: Formeln F-COV-…')
an = [[a['id'], a['wert'], a['bedeutung'], a['wirkt'], a.get('hinweis', ''), quellen(a['quellen'])] for a in j['annahmen']]
blatt('Annahmen', ['ID', 'Wert', 'Bedeutung', 'Wirkt auf', 'Hinweis', 'Quelle im Code'], an, [8, 26, 60, 36, 36, 44], 'Annahmen',
      'Feste Werte im Code, die Ergebnisse beeinflussen. Sie sind Vereinfachungen oder Musterwerte und sollten mit dem Mandanten abgestimmt werden, bevor ein Ergebnis weitergegeben wird.')
qu = [[q['ref'], q['ort'], q['summe'], ', '.join(x['id'] for x in j['regeln'] + j['formeln'] + j['annahmen'] if q['ref'] in (x.get('quellen') or []))] for q in j['quellen']]
blatt('Quellen', ['Quelle', 'Ort', 'Prüfsumme', 'Verwendet in'], qu, [30, 70, 16, 60], 'Quellen',
      'Ändert sich der Code einer Quelle, ändert sich ihre Prüfsumme. Die GitHub-Prüfung schlägt dann an, bis die Beschreibung geprüft ist.')
ae = [[a[0], a[1]] for a in j['aenderungen']]
blatt('Änderungen', ['Datum', 'Änderung'], ae, [14, 110], 'Aenderungen')

# ---------------------------------------------------------------- Übersicht (erstes Blatt)
ws = wb.active
ws.title = 'Übersicht'
ws.sheet_properties.tabColor = NAVY
ws['A1'] = 'Delta · Regelwerk und Formeln'
ws['A1'].font = F_TITEL
ws['A2'] = 'Stand ' + j['stand'] + ' · Fassung ' + j['fassung'] + ' · erzeugt aus dem Code von Delta. Musterwerte und Annahmen sind gekennzeichnet.'
ws['A2'].font = F_KLEIN
ws['A3'] = 'Gültig ist nur die Fassung in ' + ORT + '. Diese Datei ist ein Abzug und veraltet, sobald Regeln geändert werden: Fassung dort vergleichen.'
ws['A3'].font = Font(name=SCHRIFT, size=10, bold=True, color=BRONZE)
ws.merge_cells('A3:C3')
ws['A3'].alignment = OBEN
ws.row_dimensions[3].height = 28
ws['A4'] = 'Inhalt'
ws['A4'].font = F_UNTER
inhalt = [
    ('Beurteilungsregeln', 'Ampeln, Schwellen, Segmente, Stufen, Finanzstatus, Planung, Risikomatrix, Budgetstatus', 'Beurteilungsregeln', 3),
    ('Kennzahlen', 'Finanzkennzahlen mit Formel, Zielbereich, Branchenwert und erster Reaktion', 'Kennzahlen', 3),
    ('Branchenkennzahlen', 'Formeln der Branchenpakete', 'Branchenkennzahlen', 3),
    ('Formeln', 'Berechnungen hinter Frühwarnung, Finanzstatus, Vorschau, Stresstest, Budgets, Obligo, Controlling-Report und BWA', 'Formeln', 3),
    ('Pakete', 'Je Branchenpaket: Frühwarnung (nicht anwendbar, Bezeichnungen, Sammelkonten) und BWA-Zeilen', 'Pakete', 3),
    ('Paketwerte', 'Zielbereiche und Branchenwerte der Finanzkennzahlen je Paket', 'Paketwerte', 3),
    ('Kreditauflagen', 'Kreditauflagen der Mustermandanten', 'Kreditauflagen', 3),
    ('Annahmen', 'Feste Werte im Code, die Ergebnisse beeinflussen', 'Annahmen', 3),
    ('Quellen', 'Fundstellen im Code mit Prüfsumme', 'Quellen', 3),
]
ws['A5'], ws['B5'], ws['C5'] = 'Blatt', 'Inhalt', 'Einträge'
for c in ('A5', 'B5', 'C5'):
    ws[c].font, ws[c].fill = F_KOPF, PatternFill('solid', fgColor=NAVY)
for n, (name, text, blattname, erste) in enumerate(inhalt, 6):
    a = ws.cell(row=n, column=1, value=name)
    a.hyperlink = "#'%s'!A1" % blattname
    a.font = Font(name=SCHRIFT, size=10, color=BRONZE, underline='single')
    ws.cell(row=n, column=2, value=text).font = F_TEXT
    z = ws.cell(row=n, column=3, value="=COUNTA('%s'!A%d:A2000)" % (blattname, erste))
    z.font, z.number_format = F_TEXT, '0'
    for c in range(1, 4):
        ws.cell(row=n, column=c).border = LINIE
        ws.cell(row=n, column=c).alignment = OBEN
r = 6 + len(inhalt) + 1
ws.cell(row=r, column=1, value='So liest man das Regelwerk').font = F_UNTER
lesen = [
    'Ampeln und Segmente sind Prüfanlässe, keine Feststellungen. Ob ein Insolvenzgrund vorliegt, beurteilen Geschäftsführung und Rechtsanwalt.',
    '„nicht verfügbar“ heißt: Daten fehlen, Delta schätzt nicht. „nicht anwendbar“ heißt: die Kennzahl passt nicht zur Branche. Beides zählt nicht für das Segment.',
    'Spalte „Pflege“: „automatisch aus dem Code“ wird bei jeder Erzeugung neu gelesen; „beschrieben in regeln.js“ ist eine Beschreibung in Worten, die bei Codeänderungen geprüft wird.',
    'Feste Werte in Formeln (z. B. Umsatzsteuer-Mischsatz, Mindestliquidität) stehen im Blatt „Annahmen“.',
]
for n, t in enumerate(lesen, r + 1):
    ws.cell(row=n, column=1, value='• ' + t).font = F_TEXT
    ws.merge_cells(start_row=n, start_column=1, end_row=n, end_column=3)
    ws.cell(row=n, column=1).alignment = OBEN
    ws.row_dimensions[n].height = 28
r = r + len(lesen) + 2
ws.cell(row=r, column=1, value='Pflege').font = F_UNTER
pflege = [
    'Die Datei wird aus dem Code erzeugt (dokumentation/regelwerk im Repository) und steht nach jeder Änderung in ' + ORT + ', sichtbar für Administrator und Berater.',
    'Ändert sich eine Regel oder Formel im Code, schlägt die GitHub-Prüfung an, bis die Beschreibung in dokumentation/regelwerk/regeln.js geprüft und die Datei neu erzeugt ist.',
    'Neue Regeln und Formeln werden in regeln.js ergänzt; Schwellen, Kennzahlen, Pakete, BWA und Kreditauflagen kommen automatisch.',
]
for n, t in enumerate(pflege, r + 1):
    ws.cell(row=n, column=1, value='• ' + t).font = F_TEXT
    ws.merge_cells(start_row=n, start_column=1, end_row=n, end_column=3)
    ws.cell(row=n, column=1).alignment = OBEN
    ws.row_dimensions[n].height = 28
ws.column_dimensions['A'].width = 26
ws.column_dimensions['B'].width = 100
ws.column_dimensions['C'].width = 12
ws.sheet_view.showGridLines = False

# Kopfzeile in Navy, Seiten für den Druck quer und auf Breite
for s in wb.worksheets:
    s.page_setup.orientation = 'landscape'
    s.page_setup.paperSize = s.PAPERSIZE_A3
    s.page_setup.fitToWidth = 1
    s.page_setup.fitToHeight = 0
    s.sheet_properties.pageSetUpPr.fitToPage = True
    s.print_options.gridLines = False
    s.oddFooter.left.text = 'Delta · Regelwerk · Stand ' + j['stand'] + ' · Fassung ' + j['fassung'] + ' · gültig nur die Fassung in Delta'
    s.oddFooter.right.text = 'Seite &P von &N'

wb.properties.title = 'Delta · Regelwerk und Formeln'
wb.properties.creator = 'Soll-Ist-IQ · Delta'
wb.properties.keywords = KENNUNG
wb.calculation.fullCalcOnLoad = True
wb.save(ZIEL)
print('Regelwerk: ' + os.path.relpath(ZIEL, os.path.join(HIER, '..', '..')) + ' geschrieben.')
