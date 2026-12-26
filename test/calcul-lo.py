# Compare les valeurs calculées par Bureautique à un recalcul complet de LibreOffice, et vérifie la lecture par openpyxl.
# python3 -I test/calcul-lo.py out/calcul/x.xlsx ...
import sys,re,zipfile,subprocess,os,datetime,shutil
import openpyxl
def strip(src,dst):
    zi=zipfile.ZipFile(src);zo=zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED)
    for n in zi.namelist():
        d=zi.read(n)
        if n.startswith('xl/worksheets/sheet'):
            s=d.decode();s=re.sub(r'(</f>)<v>[^<]*</v>',r'\1',s);s=re.sub(r'(<c [^>]*?) t="(?:str|e|b)"([^>]*>)(<f)',r'\1\2\3',s);d=s.encode()
        zo.writestr(n,d)
    zo.close()
def num(v):
    if isinstance(v,datetime.datetime): return (v-datetime.datetime(1899,12,30)).total_seconds()/86400
    if isinstance(v,datetime.date): return (v-datetime.date(1899,12,30)).days
    if isinstance(v,datetime.time): return (v.hour*3600+v.minute*60+v.second)/86400
    return v
for p in sys.argv[1:]:
    b=os.path.basename(p)[:-5];t='/tmp/lo-calcul-w/'+b;shutil.rmtree(t,ignore_errors=True);os.makedirs(t)
    f=openpyxl.load_workbook(p);w=openpyxl.load_workbook(p,data_only=True)
    strip(p,t+'/'+b+'.xlsx');subprocess.run(['soffice','--headless','-env:UserInstallation=file:///tmp/lo-calcul','--convert-to','xlsx:Calc MS Excel 2007 XML','--outdir',t+'/o',t+'/'+b+'.xlsx'],capture_output=True)
    l=openpyxl.load_workbook(t+'/o/'+b+'.xlsx',data_only=True);n=bad=0
    for s in f.sheetnames:
        for row in f[s].iter_rows():
            for c in row:
                if c.data_type!='f': continue
                n+=1;a=num(w[s][c.coordinate].value);x=num(l[s][c.coordinate].value);a='' if a is None else a;x='' if x is None else x
                if isinstance(a,(int,float)) and isinstance(x,(int,float)):
                    if abs(a-x)<=1e-7*max(1,abs(a)): continue
                elif a==x: continue
                bad+=1
                if bad<40: print('  ',s,c.coordinate,getattr(c.value,'text',c.value),'trame',repr(a),'lo',repr(x))
    print(b,n,'formules,',bad,'écarts')
