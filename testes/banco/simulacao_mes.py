"""Simula 1 mês de uso real: 90 veículos, 100 motoristas, ~900 abastecimentos.
Mede alertas falsos em dados corretos, se erros plantados são pegos, e o tempo das funções."""
import json, random, time, uuid, datetime as dt, collections
import psycopg
random.seed(7)
import testes  # recria o banco e roda a bateria (garante base limpa + funções)
from testes import q, svc, admin, conf, recriar

recriar()
cx = psycopg.connect('host=/tmp port=5433 user=postgres dbname=t', autocommit=False)
testes.cx = cx
CONF = admin("insert into auth.users (email) values ('carolina@usuarios.arizona.local') returning id")
admin("insert into comb_conferentes (perfil, user_id, nome) values ('admin', %s, 'Carolina')", (CONF,))
def conf2(sql, a=()): return q(sql, a, papel='authenticated', uid=CONF, email='carolina@usuarios.arizona.local')
admin("delete from comb_vinculos_historico; delete from comb_vinculos; delete from comb_precos; delete from comb_postos; delete from comb_veiculos; delete from comb_motoristas")

TIPOS = [('diesel_s10', 80, 8, 11, 6.59), ('diesel_s10', 275, 2.2, 3.2, 6.59), ('gasolina', 55, 10, 13, 6.89), ('diesel_s500', 300, 2.0, 3.0, 6.39)]
postos = []
for i in range(8):
    lat, lng = 0.03 + i * 0.2, -51.07 + i * 0.02
    pid = admin("insert into comb_postos (nome, cidade, lat, lng, raio_m) values (%s,'AP',%s,%s,300) returning id", (f'Posto {i}', lat, lng))
    for c, *_ in TIPOS: pass
    for comb, base in [('diesel_s10', 6.59), ('diesel_s500', 6.39), ('gasolina', 6.89), ('etanol', 5.49)]:
        admin("insert into comb_precos (posto_id, combustivel, preco, vigente_desde) values (%s,%s,%s,current_date - 60)", (pid, comb, base + (i % 3) * 0.04))
    postos.append((pid, lat, lng))

veic = []
for i in range(90):
    comb, tanque, kmin, kmax, _ = random.choices(TIPOS, weights=[50, 15, 20, 5])[0]
    placa = f'SIM{i // 10}{chr(65 + i % 10)}{i % 100:02d}'
    km0 = random.randint(10000, 200000)
    vid = admin("insert into comb_veiculos (placa, modelo, combustivel, tanque_litros, kml_min, kml_max, km_atual) values (%s,'Sim',%s,%s,%s,%s,%s) returning id",
                (placa, comb, tanque, kmin, kmax, km0))
    veic.append(dict(id=vid, comb=comb, tanque=tanque, kml=(kmin + kmax) / 2, km=km0, placa=placa))

mot = []
for i in range(100):
    cpf = f'{random.randint(10**10, 10**11 - 1)}'
    mid = admin("insert into comb_motoristas (nome, cpf, cnh_validade) values (%s,%s,'2030-01-01') on conflict do nothing returning id", (f'Motorista {i}', cpf))
    if mid: mot.append(dict(id=mid, cpf=cpf))

# login de todos (CPF de 4 dígitos pode empatar: usa +2 quando pedir)
tok = {}
empates = 0
for m in mot:
    r = svc('comb_login', cpf4=m['cpf'][:4], cpf6=None, ip=f'10.0.{random.randint(0,255)}.{random.randint(0,255)}', ua='sim')
    if r['status'] == 'mais_digitos':
        empates += 1
        r = svc('comb_login', cpf4=m['cpf'][:4], cpf6=m['cpf'][4:6], ip='10.1.1.1', ua='sim')
    tok[m['id']] = r.get('token')
print(f'logins: {sum(1 for t in tok.values() if t)}/{len(mot)} ok, {empates} empates nos 4 dígitos')

# vínculos iniciais há 40 dias: 90 motoristas nos 90 veículos (10 reservas)
for v, m in zip(veic, mot):
    conf2('select comb_vincular_admin(%s,%s)', (v['id'], m['id']))
    v['mot'] = m['id']
admin("update comb_vinculos_historico set inicio = now() - interval '40 days'")
admin("update comb_vinculos set desde = now() - interval '40 days'")
reservas = [m['id'] for m in mot[90:]]

# 30 dias: cada veículo abastece ~10x; erros plantados em ~8%
erros_plantados = collections.Counter(); pegos = collections.Counter(); falsos = collections.Counter()
limpos = 0; tempos = []; trocas = 0
eventos = []
for v in veic:
    t = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=30)
    for k in range(10):
        t += dt.timedelta(hours=random.uniform(50, 80))
        if t > dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=10): break
        eventos.append((t, v))
eventos.sort(key=lambda e: e[0])
# o envio só aceita hora do celular até 72 h atrás: simula "ao vivo" movendo o histórico
# (todos os registros com data_hora real no passado ficam > 72 h); por isso o relógio é deslocado:
# os registros são enviados com quando=None e a data é ajustada depois no banco.
for t, v in eventos:
    # troca de motorista em 3% dos abastecimentos (pelo app: reserva assume)
    if random.random() < 0.03 and reservas:
        novo = reservas.pop(0); reservas.append(v['mot'])
        svc('comb_assumir_veiculo', token=tok[novo], veiculo=v['id']); v['mot'] = novo; trocas += 1
        admin("update comb_vinculos_historico set inicio = %s where veiculo_id=%s and fim is null", (t - dt.timedelta(hours=2), v['id']))
        admin("update comb_vinculos_historico set fim = %s where veiculo_id=%s and fim > now() - interval '1 minute'", (t - dt.timedelta(hours=2), v['id']))
    litros = round(v['tanque'] * random.uniform(0.45, 0.9))
    rodado = round(litros * v['kml'] * random.uniform(0.92, 1.08))
    pid, plat, plng = random.choice(postos)
    preco = admin("select comb_preco_vigente(%s,%s)", (pid, v['comb']))
    km = v['km'] + rodado; valor = round(litros * float(preco)); lat, lng = plat + random.uniform(-0.001, 0.001), plng
    erro = None
    if random.random() < 0.08:
        erro = random.choice(['km_menor', 'km_salto', 'valor_alto', 'gps_longe', 'litros_alto'])
        erros_plantados[erro] += 1
        if erro == 'km_menor': km = v['km'] - 50
        if erro == 'km_salto': km = v['km'] + 5000
        if erro == 'valor_alto': valor = round(v['tanque'] * float(preco) * 1.4)
        if erro == 'gps_longe': lat += 0.2
        if erro == 'litros_alto': litros = round(v['tanque'] * 1.3)
    t0 = time.perf_counter()
    r = svc('comb_registrar', token=tok[v['mot']], veiculo=v['id'], km=km, valor=valor, litros=litros, posto=pid, posto_informado=None,
            posto_sugerido_gps=True, lat=lat, lng=lng, precisao=8, foto_path='f.jpg', data_hora=None, id_cliente=str(uuid.uuid4()))
    tempos.append(time.perf_counter() - t0)
    assert r['status'] == 'ok', r
    admin('update comb_abastecimentos set data_hora=%s where id=%s', (t, r['id']))
    al = set(r['alertas'])
    esperado = {'km_menor': 'KM_MENOR_QUE_ANTERIOR', 'km_salto': 'KM_SALTO_ALTO', 'valor_alto': 'VALOR_ACIMA_TANQUE',
                'gps_longe': 'GPS_LONGE_POSTO', 'litros_alto': 'LITROS_ACIMA_TANQUE'}
    if erro:
        if esperado[erro] in al: pegos[erro] += 1
        if erro != 'km_menor' and erro != 'km_salto': v['km'] = km
        elif erro == 'km_salto': pass  # KM atual fica inflado até o conferente recusar
    else:
        v['km'] = km
        if al: falsos.update(al)
        else: limpos += 1
    # conferente: recusa os erros de KM (como faria na vida real), aprova o resto lendo a foto
    if erro in ('km_menor', 'km_salto'):
        conf2("select comb_conferir(%s::bigint,'recusado',null,null,'KM errado')", (r['id'],))
    else:
        conf2("select comb_conferir(%s::bigint,'aprovado',%s::numeric,%s::numeric,null)", (r['id'], litros, round(litros * float(preco), 2)))

n = len(eventos); corretos = n - sum(erros_plantados.values())
print(f'abastecimentos: {n}  (corretos {corretos}, com erro plantado {sum(erros_plantados.values())}), trocas de motorista: {trocas}')
print(f'corretos sem nenhum alerta: {limpos}/{corretos} ({100*limpos/corretos:.1f}%)')
print('alertas em registros corretos (falsos):', dict(falsos) or 'nenhum')
print('erros plantados pegos:', {k: f'{pegos[k]}/{erros_plantados[k]}' for k in erros_plantados})
kml_fora = admin("select count(*) from comb_abastecimentos where status='aprovado' and 'KML_FORA_DA_FAIXA' = any(alertas)")
kml_calc = admin("select count(*) from comb_abastecimentos where status='aprovado' and kml is not null")
print(f'km/l calculado em {kml_calc} aprovados; fora da faixa: {kml_fora}')
inflados = admin("select count(*) from comb_veiculos v where km_atual > (select max(km) from comb_abastecimentos a where a.veiculo_id=v.id and status<>'recusado')")
print(f'veículos com KM atual inflado por KM recusado: {inflados}')
tempos.sort()
print(f'tempo do registro no banco: mediana {1000*tempos[len(tempos)//2]:.1f} ms, pior {1000*tempos[-1]:.1f} ms')
t0 = time.perf_counter(); conf2("select count(*) from comb_v_abastecimentos where status='pendente'"); conf2("select * from comb_v_abastecimentos order by data_hora desc limit 300")
print(f'fila da conferência (300 últimos): {1000*(time.perf_counter()-t0):.1f} ms')
t0 = time.perf_counter(); r = conf2("select comb_quem_dirigia(%s, now() - interval '12 days')", (veic[5]['placa'],))
print(f'consulta de multa: {1000*(time.perf_counter()-t0):.1f} ms → {r["vinculo"]["motorista"] if r["vinculo"] else None}')
