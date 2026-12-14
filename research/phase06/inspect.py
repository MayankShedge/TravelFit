"""Offline aggregate inspection of the pinned India_GTFS Mumbai suburban rail sample."""
import csv,sys,io,zipfile,hashlib,resource,time,collections,datetime
start=time.perf_counter()
path=sys.argv[1]
if hashlib.sha256(open(path,'rb').read()).hexdigest()!='364c152ab8d329056bbbc7c582a5d96ba8e2705dd7396aecbd8b65362170f039':
    sys.exit('Different snapshot. Review provenance and calendars before rerunning.')
z=zipfile.ZipFile(path)
def rows(name):
    with z.open(name+'.txt') as f:
        yield from csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig'))
day='20261220'
assert 'calendar_dates.txt' not in z.namelist()
cal={r['service_id']:r for r in rows('calendar')}
active={k for k,r in cal.items() if r['start_date']<=day<=r['end_date'] and r['sunday']=='1'}
assert datetime.datetime.strptime(day,'%Y%m%d').weekday()==6
stops={r['stop_id'] for r in rows('stops')}
trips={r['trip_id']:r['service_id'] for r in rows('trips')}
runs=collections.defaultdict(list)
def secs(t):
    h,m,s=map(int,t.split(':'))
    return h*3600+m*60+s
late=0
for r in rows('stop_times'):
    t=r['trip_id']; a=secs(r['arrival_time']); b=secs(r['departure_time'])
    assert t in trips and trips[t] in cal and r['stop_id'] in stops
    late+=b>=86400
    runs[t].append((int(r['stop_sequence']),a,b,r['stop_id']))
bad=0
pairs=collections.defaultdict(list)
for t,ls in runs.items():
    ls.sort()
    bad+=any(x[1]>x[2] for x in ls) or any(x[0]>=y[0] or x[2]>y[1] for x,y in zip(ls,ls[1:]))
    if trips[t] in active:
        for a,b in [('csmt','kalyan'),('kalyan','neral'),('neral','kalyan'),('kalyan','csmt'),('csmt','neral'),('neral','csmt'),('csmt','panvel'),('panvel','csmt')]:
            times={x[3]:x for x in ls}
            if a in times and b in times and times[a][0]<times[b][0]:
                pairs[a,b].append((times[a][2],times[b][1]))
print('routes stops trips runs rows late bad',len(list(rows('routes'))),len(stops),len(trips),len(runs),sum(map(len,runs.values())),late,bad)
for k,v in pairs.items():
    win=[(a,b) for a,b in sorted(v) if a>=21600 and b<=75600]
    print(k,len(v),len(win),'first in window',win[:1])
print('matches',[s for s in stops if any(k in s for k in ('lonav','mathera','alib','malav','mandwa'))])
print('elapsed ms',round(1000*(time.perf_counter()-start)), 'peak MiB macOS',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1048576)
for number in ['96107','98027']:
    for trip in rows('trips'):
        if trip['trip_short_name']==number and trip['service_id'] in active:
            print(number,[(x[3],x[1]//3600,x[1]%3600//60) for x in runs[trip['trip_id']] if x[3] in ('csmt','kalyan','neral','panvel')])
