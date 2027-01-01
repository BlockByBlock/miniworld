def bo(l1,l2,a,b,bn=50,cd=7):
  L=skill('boulder')['levels']; w=lambda x:round(x*.72)
  L[0]['abilities']['skill3'].update(damage=l1,wardenDamage=w(l1)); L[1]['abilities']['skill3'].update(damage=l2,wardenDamage=w(l2))
  ver('landslide')['abilities']['skill3'].update(damage=a,wardenDamage=w(a)); ver('fire_rock')['abilities']['skill3'].update(damage=b,wardenDamage=w(b),cooldown=cd); ver('fire_rock')['abilities']['skill3']['burn']['damage']=bn
def ru(l1,l2,a,b):
  L=skill('rubble')['levels']; w=lambda x:round(x*.72)
  for o,x in ((L[0],l1),(L[1],l2),(ver('hail'),a),(ver('solid_ground'),b)): o['style']['rubble'].update(damage=x,wardenDamage=w(x))
def base(j,jw):
  st=next(b for b in d['berserker']['tree'] if b['name']=='Earthshaker')['style']['moves']; st['jump'].update(damage=j,wardenDamage=jw)
def la(p,t): skill('second_jump')['levels'][0]['style']['landed']={'armorPct':p,'seconds':t}
def sj(a2,a3,b2):
  m=ver('third_jump')['style']['moves']; w=lambda x:round(x*.71)
  m['jump2'].update(damage=a2,wardenDamage=w(a2)); m['jump3'].update(damage=a3,wardenDamage=w(a3)); ver('sky_high')['style']['moves']['jump2'].update(damage=b2,wardenDamage=w(b2))
def fw(t1,t2,a,b):
  L=skill('full_weight')['levels']; L[0]['style']['full']['times']=t1; L[1]['style']['full']['times']=t2
  ver('falling_star')['style']['full']['times']=a; ver('deep_crater')['style']['full']['times']=b
def ro(a,b,c,e):
  L=skill('rock_hard')['levels']; L[0]['style']['rock']['pct']=a; L[1]['style']['rock']['pct']=b
  ver('solid_rock')['style']['rock']['pct']=c; ver('sharp_edges')['style']['rock']['pct']=e
def ruw(l1,l2,a,b):
  L=skill('rubble')['levels']
  for o,x in ((L[0],l1),(L[1],l2),(ver('hail'),a),(ver('solid_ground'),b)): o['style']['rubble'].update(wardenDamage=x)
def bow(l1,l2,a,b):
  L=skill('boulder')['levels']
  for o,x in ((L[0],l1),(L[1],l2),(ver('landslide'),a),(ver('fire_rock'),b)): o['abilities']['skill3'].update(wardenDamage=x)
def bash(x,xw):
  st=next(b for b in d['berserker']['tree'] if b['name']=='Earthshaker')['style']['moves']
  for k in ('bash1','bash2'): st[k].update(damage=x,wardenDamage=xw)
def bst(s,w,a,b):
  skill('boulder')['levels'][0]['abilities']['skill3']['stun']={'seconds':s,'warden':w}; ver('landslide')['abilities']['skill3']['stun']={'seconds':a,'warden':b}
