"""Testes do banco do Controle de Combustível com dados simulados.
Recria o banco do zero (molde do Supabase + migrações 0001-0005 + dados de exemplo) e roda cenários."""
import json, subprocess, sys, uuid, datetime as dt
import psycopg
from psycopg.types.json import Jsonb

import os
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PG = ['psql', '-h', '/tmp', '-p', '5433', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q']

def recriar():
    subprocess.run(PG + ['-c', 'drop database if exists t with (force)'], check=True, capture_output=True)
    subprocess.run(PG + ['-c', 'create database t'], check=True, capture_output=True)
    arqs = [os.path.join(os.path.dirname(__file__), '00_supabase_stub.sql')] + [f'{REPO}/supabase/migrations/{n}' for n in sorted(
        __import__('os').listdir(f'{REPO}/supabase/migrations'))] + [f'{REPO}/supabase/seed_combustivel_exemplo.sql']
    for a in arqs:
        r = subprocess.run(PG + ['-d', 't', '-f', a], capture_output=True, text=True)
        if r.returncode: sys.exit(f'falhou {a}: {r.stderr}')

recriar()
cx = psycopg.connect('host=/tmp port=5433 user=postgres dbname=t', autocommit=False)

def q(sql, args=(), papel=None, uid=None, email=None, um=True):
    """Executa como um papel do Supabase (service_role, authenticated, anon) numa transação."""
    with cx.cursor() as c:
        try:
            if papel:
                c.execute(f'set local role {papel}')
                claims = {'role': papel}
                if uid: claims |= {'sub': str(uid), 'email': email or ''}
                c.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps(claims),))
            c.execute(sql, args)
            r = c.fetchall() if c.description else None
            cx.commit()
            if r is None: return None
            return (r[0][0] if r else None) if um else r
        except Exception:
            cx.rollback(); raise

def svc(fn, **kw):
    cols = ', '.join(f'p_{k} => %({k})s' for k in kw)
    return q(f'select {fn}({cols})', kw, papel='service_role')

def admin(sql, args=()):  # como postgres (SQL Editor)
    return q(sql, args)

RES = []
def ok(nome, cond, info=''):
    RES.append((nome, bool(cond), info))
    print(('  OK   ' if cond else '  FALHA') + f'  {nome}' + (f'  → {info}' if info and not cond else ''))

def erro(nome, f, contem=''):
    try:
        f(); ok(nome, False, 'não deu erro')
    except Exception as e:
        ok(nome, contem.lower() in str(e).lower(), str(e)[:120])

def atras(h): return (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=h)).isoformat()
ID = lambda tabela, campo, val: admin(f'select id from {tabela} where {campo} = %s', (val,))

# ---------------------------------------------------------------- dados extras
admin("insert into comb_motoristas (nome, cpf, telefone, cnh_validade, ativo) values ('Inativo da Silva','55544433322','9699','2030-01-01', false)")
admin("insert into comb_veiculos (placa, modelo, combustivel, tanque_litros, kml_min, kml_max, km_atual) values ('QLE5E67','S10','diesel_s10',76,8,11,120000)")
CONF = admin("insert into auth.users (email) values ('carolina@usuarios.arizona.local') returning id")
admin("insert into comb_conferentes (user_id, nome) values (%s, 'Carolina')", (CONF,))
admin("update comb_conferentes set perfil='admin'")  # nos testes antigos, quem confere também cadastra
OUTRO = admin("insert into auth.users (email) values ('curioso@usuarios.arizona.local') returning id")  # logado, não conferente
def conf(sql, args=()): return q(sql, args, papel='authenticated', uid=CONF, email='carolina@usuarios.arizona.local')
def curioso(sql, args=()): return q(sql, args, papel='authenticated', uid=OUTRO, email='curioso@usuarios.arizona.local')

V = {p: ID('comb_veiculos', 'placa', p) for p in ['QLA1A23', 'QLB2B34', 'QLC3C45', 'QLD4D56', 'QLE5E67']}
M = {n: ID('comb_motoristas', 'cpf', c) for n, c in [('joao', '12345678901'), ('pedro', '98765432100'), ('carlos', '12349988776'), ('marcos', '45678912300'), ('inativo', '55544433322')]}
P = {n: ID('comb_postos', 'nome', x) for n, x in [('centro', 'Posto Exemplo Centro'), ('br', 'Posto Exemplo BR-156 Km 12'), ('fg', 'Posto Exemplo Ferreira Gomes')]}
CENTRO = (0.0355, -51.0705)

print('\n== 1. Login do motorista')
r = svc('comb_login', cpf4='9876', cpf6=None, ip='1.1.1.1', ua='t'); ok('CPF 9876 entra como Pedro', r['status'] == 'ok' and r['motorista']['nome'].startswith('Pedro'))
T_PEDRO = r['token']
r = svc('comb_login', cpf4='1234', cpf6=None, ip='1.1.1.1', ua='t'); ok('1234 empata e pede +2 dígitos', r['status'] == 'mais_digitos')
r = svc('comb_login', cpf4='1234', cpf6='56', ip='1.1.1.1', ua='t'); ok('1234+56 = João', r['status'] == 'ok' and 'João' in r['motorista']['nome']); T_JOAO = r['token']
r = svc('comb_login', cpf4='1234', cpf6='99', ip='1.1.1.1', ua='t'); ok('1234+99 = Carlos', r['status'] == 'ok' and 'Carlos' in r['motorista']['nome']); T_CARLOS = r['token']
r = svc('comb_login', cpf4='4567', cpf6=None, ip='1.1.1.1', ua='t'); T_MARCOS = r['token']
r = svc('comb_login', cpf4='12ab', cpf6=None, ip='1.1.1.1', ua='t'); ok('letras no CPF = inválido', r['status'] == 'invalido')
r = svc('comb_login', cpf4='5554', cpf6=None, ip='1.1.1.1', ua='t'); ok('motorista inativo não entra', r['status'] == 'nao_encontrado')
for i in range(8): svc('comb_login', cpf4='0000', cpf6=None, ip='9.9.9.9', ua='t')
r = svc('comb_login', cpf4='9876', cpf6=None, ip='9.9.9.9', ua='t'); ok('8 erros no mesmo IP bloqueiam', r['status'] == 'bloqueado')
r = svc('comb_login', cpf4='9876', cpf6=None, ip='2.2.2.2', ua='t'); ok('outro IP continua entrando', r['status'] == 'ok')
ok('novo celular do Pedro desliga o anterior', svc('comb_sessao', token=T_PEDRO)['status'] == 'sem_sessao')
T_PEDRO = r['token']
ok('celular ativado vira evento', admin("select count(*) from comb_eventos where tipo='celular_ativado' and detalhe->>'desligou_anterior'='true'") >= 1)
ok('token inventado não abre sessão', svc('comb_sessao', token='xyz')['status'] == 'sem_sessao')

print('\n== 2. Sessão e vínculo pelo app')
s = svc('comb_sessao', token=T_PEDRO); ok('sessão do Pedro mostra QLB2B34', s['veiculo'] and s['veiculo']['placa'] == 'QLB2B34')
lst = svc('comb_veiculos_lista', token=T_PEDRO)['veiculos']; ok('lista de veículos marca o meu', any(v['meu'] and v['placa'] == 'QLB2B34' for v in lst))
r = svc('comb_assumir_veiculo', token=T_PEDRO, veiculo=V['QLA1A23']); ok('Pedro assume QLA1A23 (era do João)', r['status'] == 'ok' and r['tirou_de'])
ok('João fica sem veículo', svc('comb_sessao', token=T_JOAO)['veiculo'] is None)
ok('QLB2B34 fica livre', admin('select count(*) from comb_vinculos where veiculo_id=%s', (V['QLB2B34'],)) == 0)
ok('histórico do João encerrado como outro_motorista', admin("select encerrado_por from comb_vinculos_historico where motorista_id=%s and veiculo_id=%s order by id desc limit 1", (M['joao'], V['QLA1A23'])) == 'outro_motorista')
ok('assumir o mesmo de novo não muda', svc('comb_assumir_veiculo', token=T_PEDRO, veiculo=V['QLA1A23'])['mudou'] is False)
ok('um vínculo aberto por veículo no histórico', admin('select max(c) from (select count(*) c from comb_vinculos_historico where fim is null group by veiculo_id) x') == 1)
ok('um vínculo aberto por motorista no histórico', admin('select max(c) from (select count(*) c from comb_vinculos_historico where fim is null group by motorista_id) x') == 1)

print('\n== 3. Vínculo pelo conferente (aba Vínculos)')
erro('logado sem ser conferente não vincula', lambda: curioso('select comb_vincular_admin(%s,%s)', (V['QLB2B34'], M['joao'])), 'permiss')
erro('visitante sem login não vincula', lambda: q('select comb_vincular_admin(%s,%s)', (V['QLB2B34'], M['joao']), papel='anon'), 'permission denied')
r = conf('select comb_vincular_admin(%s,%s)', (V['QLB2B34'], M['joao'])); ok('conferente vincula João ao QLB2B34', r['status'] == 'ok' and r['mudou'])
ok('app do João passa a mostrar QLB2B34', svc('comb_sessao', token=T_JOAO)['veiculo']['placa'] == 'QLB2B34')
h = admin("select row_to_json(h) from comb_vinculos_historico h where motorista_id=%s and fim is null", (M['joao'],))
ok('histórico guarda origem admin e quem fez', h['origem'] == 'admin' and h['definido_por'] == 'carolina', h)
r = conf('select comb_vincular_admin(%s,%s)', (V['QLB2B34'], M['pedro'])); ok('conferente passa Pedro do QLA para o QLB', r['status'] == 'ok')
ok('João e QLA ficam livres', svc('comb_sessao', token=T_JOAO)['veiculo'] is None and admin('select count(*) from comb_vinculos where veiculo_id=%s', (V['QLA1A23'],)) == 0)
ok('encerramentos marcados admin + carolina', admin("select count(*) from comb_vinculos_historico where encerrado_por='admin' and encerrado_por_usuario='carolina'") == 2)
ok('evento vinculo_admin registrado', admin("select count(*) from comb_eventos where tipo='vinculo_admin'") == 2)
r = conf('select comb_vincular_admin(%s,%s)', (V['QLB2B34'], M['pedro'])); ok('repetir o mesmo não muda nada', r['mudou'] is False)
r = conf('select comb_vincular_admin(%s,null)', (V['QLE5E67'],)); ok('desvincular veículo já vazio não gera evento', r['mudou'] is False)
r = conf('select comb_vincular_admin(%s,%s)', (V['QLB2B34'], M['inativo'])); ok('não vincula motorista inativo', r['status'] == 'erro')
r = conf('select comb_vincular_admin(%s,null)', (V['QLB2B34'],)); ok('desvincular Pedro', r['status'] == 'ok' and svc('comb_sessao', token=T_PEDRO)['veiculo'] is None)
ok('evento desvinculo_admin registrado', admin("select count(*) from comb_eventos where tipo='desvinculo_admin'") == 1)
conf('select comb_vincular_admin(%s,%s)', (V['QLB2B34'], M['pedro']))
conf('select comb_vincular_admin(%s,%s)', (V['QLA1A23'], M['joao']))
conf('select comb_vincular_admin(%s,%s)', (V['QLE5E67'], M['carlos']))
erro('conferente não grava vínculo direto na tabela', lambda: conf('insert into comb_vinculos values (%s,%s)', (V['QLD4D56'], M['marcos'])), 'permission denied')
ok('integridade: 1 aberto por veículo/motorista', admin('select coalesce(max(c),1) from (select count(*) c from comb_vinculos_historico where fim is null group by veiculo_id union all select count(*) from comb_vinculos_historico where fim is null group by motorista_id) x') == 1)
ok('tabela atual = histórico aberto', admin('select count(*) from comb_vinculos v full join (select * from comb_vinculos_historico where fim is null) h on h.veiculo_id=v.veiculo_id and h.motorista_id=v.motorista_id where v.veiculo_id is null or h.id is null') == 0)

print('\n== 4. Registro de abastecimento e alertas')
# os vínculos de exemplo existem há dias (empurra o histórico 100 h para trás, mantendo a ordem)
admin("update comb_vinculos_historico set inicio = inicio - interval '100 hours', fim = fim - interval '100 hours'")
def reg(tok, veic, km, valor, litros, posto=P['centro'], lat=CENTRO[0], lng=CENTRO[1], quando=None, idc=None, informado=None):
    return svc('comb_registrar', token=tok, veiculo=veic, km=int(km), valor=valor, litros=litros, posto=posto, posto_informado=informado,
               posto_sugerido_gps=True, lat=lat, lng=lng, precisao=10, foto_path='x.jpg', data_hora=quando, id_cliente=idc)
# QLB2B34: Pedro, tanque 75, diesel, km_atual 64110, preço ~6,59-6,69
r = reg(T_PEDRO, V['QLB2B34'], 64600, 400, 60, quando=atras(60)); ok('registro normal sem alerta', r['status'] == 'ok' and r['alertas'] == [], r)
A1 = r['id']
r = reg(T_PEDRO, V['QLB2B34'], 64650, 300, 45, quando=atras(59)); ok('abasteceu de novo em 1 h → INTERVALO_CURTO', 'INTERVALO_CURTO' in r['alertas'], r['alertas'])
r = reg(T_PEDRO, V['QLB2B34'], 64500, 300, 45, quando=atras(50)); ok('KM menor → KM_MENOR_QUE_ANTERIOR', 'KM_MENOR_QUE_ANTERIOR' in r['alertas'], r['alertas'])
r = reg(T_PEDRO, V['QLB2B34'], 67000, 300, 45, quando=atras(45)); ok('salto > 1.500 km → KM_SALTO_ALTO', 'KM_SALTO_ALTO' in r['alertas'], r['alertas'])
r = reg(T_PEDRO, V['QLB2B34'], 67400, 900, 90, quando=atras(40)); ok('valor e litros acima do tanque', {'VALOR_ACIMA_TANQUE', 'LITROS_ACIMA_TANQUE'} <= set(r['alertas']), r['alertas'])
r = reg(T_PEDRO, V['QLB2B34'], 67800, 500, 60, quando=atras(36)); ok('valor ÷ litros acima da tabela → PRECO_DIGITADO', 'PRECO_DIGITADO_ACIMA_TABELA' in r['alertas'], r['alertas'])
r = reg(T_PEDRO, V['QLB2B34'], 68200, 400, 60, lat=0.5, lng=-51.0, quando=atras(32)); ok('GPS longe do posto', 'GPS_LONGE_POSTO' in r['alertas'], r['alertas'])
r = reg(T_PEDRO, V['QLB2B34'], 68600, 400, 60, posto=None, informado='Posto Beira Rio', quando=atras(28)); ok('posto fora da lista', 'POSTO_FORA_LISTA' in r['alertas'], r['alertas'])
r = reg(T_PEDRO, V['QLB2B34'], 69000, 400, 60, lat=None, lng=None, quando=atras(24)); ok('sem GPS', 'SEM_GPS' in r['alertas'], r['alertas'])
r = reg(T_PEDRO, V['QLB2B34'], 69400, 400, 60, quando=atras(100)); ok('hora do celular > 72 h → DATA_HORA_SUSPEITA', 'DATA_HORA_SUSPEITA' in r['alertas'], r['alertas'])
r = reg(T_CARLOS, V['QLE5E67'], 120500, 400, 60, quando=atras(20)); ok('CNH vencida não gera aviso (desligado na 0011)', 'CNH_VENCIDA' not in admin('select alertas from comb_abastecimentos order by id desc limit 1'))
r = reg(T_JOAO, V['QLB2B34'], 70000, 400, 60); ok('não registra em veículo de outro', r['status'] == 'erro')
r = reg(T_PEDRO, V['QLB2B34'], 0, 400, 60); ok('KM zero recusado', r['status'] == 'erro')
idc = str(uuid.uuid4())
r1 = reg(T_PEDRO, V['QLB2B34'], 69800, 400, 60, quando=atras(10), idc=idc); r2 = reg(T_PEDRO, V['QLB2B34'], 69800, 400, 60, quando=atras(10), idc=idc)
ok('reenvio offline com mesmo código não duplica', r2.get('duplicado') and r1['id'] == r2['id'])
ok('registro offline usa a hora do celular', abs((admin('select data_hora from comb_abastecimentos where id=%s', (r1['id'],)) - dt.datetime.fromisoformat(atras(10))).total_seconds()) < 2)
# troca de veículo dentro de 24 h (pelo app)
svc('comb_assumir_veiculo', token=T_MARCOS, veiculo=V['QLE5E67'])  # era do Carlos
r = reg(T_MARCOS, V['QLE5E67'], 120300, 200, 30); ok('assumiu de outro há pouco → VEICULO_TROCADO_HOJE', 'VEICULO_TROCADO_HOJE' in r['alertas'], r['alertas'])

print('\n== 5. Cenários de borda (possíveis bugs)')
# 5a. abastecimento feito offline ANTES de o conferente trocar o vínculo, enviado DEPOIS
conf('select comb_vincular_admin(%s,%s)', (V['QLA1A23'], M['joao']))
r = reg(T_JOAO, V['QLA1A23'], 85500, 400, 55, quando=atras(30))  # 30 h atrás João já estava no QLA? só desde agora
# monta o cenário certo: João vinculado há 5 h, abastece offline há 2 h, conferente troca agora, celular envia depois
admin("update comb_vinculos_historico set inicio = now() - interval '5 hours' where motorista_id=%s and fim is null", (M['joao'],))
admin("update comb_vinculos set desde = now() - interval '5 hours' where motorista_id=%s", (M['joao'],))
conf('select comb_vincular_admin(%s,%s)', (V['QLA1A23'], M['marcos']))
r = reg(T_JOAO, V['QLA1A23'], 85600, 400, 55, quando=atras(2))
ok('offline feito com vínculo válido e enviado após a troca é aceito', r['status'] == 'ok', r)
# 5b. registro offline chega depois de um mais novo do mesmo veículo (fora de ordem)
svc('comb_assumir_veiculo', token=T_CARLOS, veiculo=V['QLE5E67'])
reg(T_CARLOS, V['QLE5E67'], 121500, 400, 60, quando=atras(1))
r = reg(T_CARLOS, V['QLE5E67'], 121000, 400, 60, quando=atras(8))
ok('registro antigo chegando depois não acusa KM menor à toa', 'KM_MENOR_QUE_ANTERIOR' not in r['alertas'], r['alertas'])
# 5c. motorista digita KM errado (a mais), conferente recusa, próximo registro certo
svc('comb_assumir_veiculo', token=T_JOAO, veiculo=V['QLC3C45'])
km_c = admin('select km_atual from comb_veiculos where id=%s', (V['QLC3C45'],))
r = reg(T_JOAO, V['QLC3C45'], km_c + 900000, 1500, 230, posto=P['fg'], lat=0.8569, lng=-51.1795, quando=atras(20))
conf("select comb_conferir(%s,'recusado',null,null,'KM digitado errado')", (r['id'],))
r = reg(T_JOAO, V['QLC3C45'], km_c + 400, 1500, 230, posto=P['fg'], lat=0.8569, lng=-51.1795, quando=atras(5))
ok('KM errado recusado não contamina o próximo registro', 'KM_MENOR_QUE_ANTERIOR' not in r['alertas'], f"alertas={r['alertas']} km_atual={admin('select km_atual from comb_veiculos where id=%s', (V['QLC3C45'],))}")
# 5d. veículo desativado com motorista vinculado
admin('update comb_veiculos set ativo=false where id=%s', (V['QLC3C45'],))
r = reg(T_JOAO, V['QLC3C45'], km_c + 800, 1500, 230, posto=P['fg'], lat=0.8569, lng=-51.1795)
ok('veículo desativado recebe com alerta VEICULO_INATIVO', r['status'] == 'ok' and 'VEICULO_INATIVO' in r['alertas'], r)
admin('update comb_veiculos set ativo=true where id=%s', (V['QLC3C45'],))

# 5e. relógio do celular 3 min atrasado logo depois de assumir o veículo
svc('comb_assumir_veiculo', token=T_CARLOS, veiculo=V['QLD4D56'])
r = reg(T_CARLOS, V['QLD4D56'], 32500, 200, 30, quando=(dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=3)).isoformat())
ok('relógio do celular atrasado não faz perder o registro', r['status'] == 'ok', r)
# 5f. quem nunca esteve no veículo continua bloqueado, mesmo com hora antiga
r = reg(T_PEDRO, V['QLD4D56'], 32600, 200, 30, quando=atras(40))
ok('quem não estava no veículo naquela hora é recusado', r['status'] == 'erro', r)
# 5g. assumiu agora e lança com hora de antes do vínculo: aceita, mas avisa
r = reg(T_CARLOS, V['QLD4D56'], 32700, 200, 30, quando=atras(20))
ok('hora de antes do vínculo é aceita com DATA_HORA_SUSPEITA', r['status'] == 'ok' and 'DATA_HORA_SUSPEITA' in r['alertas'], r)

print('\n== 6. Correção pelo motorista')
r = reg(T_MARCOS, V['QLA1A23'], 10, 360, 55)  # KM claramente errado
AID = r['id']; ok('KM errado gera alerta', 'KM_MENOR_QUE_ANTERIOR' in r['alertas'])
ok('não corrige registro que não foi devolvido', svc('comb_corrigir', token=T_MARCOS, id=AID, km=86000, valor=None, litros=None, foto_path=None)['status'] == 'erro')
conf("select comb_conferir(%s,'correcao',null,null,'KM errado, confira o painel')", (AID,))
ok('correção aparece na sessão do motorista', any(c['id'] == AID for c in svc('comb_sessao', token=T_MARCOS)['correcoes']))
ok('outro motorista não corrige o registro', svc('comb_corrigir', token=T_JOAO, id=AID, km=86000, valor=None, litros=None, foto_path=None)['status'] == 'erro')
r = svc('comb_corrigir', token=T_MARCOS, id=AID, km=86000, valor=None, litros=None, foto_path=None); ok('motorista corrige', r['status'] == 'ok')
a = admin('select row_to_json(a) from comb_abastecimentos a where id=%s', (AID,))
ok('volta para pendente e guarda o valor antigo', a['status'] == 'pendente' and a['historico'][-1]['antes']['km'] == 10)
ok('alerta de KM sai depois da correção (INTERVALO_CURTO continua: João abasteceu 2 h antes)', 'KM_MENOR_QUE_ANTERIOR' not in a['alertas'] and 'INTERVALO_CURTO' in a['alertas'], a['alertas'])
km_qla = admin('select km_atual from comb_veiculos where id=%s', (V['QLA1A23'],))
ok('KM atual do veículo acompanha a correção', km_qla >= 86000, km_qla)

print('\n== 7. Conferência')
erro('não conferente não confere', lambda: curioso("select comb_conferir(%s,'aprovado',60,400,null)", (A1,)), 'permiss')
r = conf("select comb_conferir(%s,'aprovado',null,null,null)", (A1,)); ok('aprovar exige litros e valor', r['status'] == 'erro')
r = conf("select comb_conferir(%s,'recusado',null,null,'  ')", (A1,)); ok('recusar exige motivo', r['status'] == 'erro')
r = conf("select comb_conferir(%s,'aprovado',60.5,401.20,null)", (A1,)); ok('aprova e calcula preço/litro', r['status'] == 'ok' and abs(float(r['preco_litro']) - 6.631) < 0.01, r)
r = conf("select comb_conferir(%s,'aprovado',60.5,401.20,null)", (A1,)); ok('não aprova duas vezes', r['status'] == 'erro')
ids = [x[0] for x in admin("select id from comb_abastecimentos where veiculo_id=%s and status='pendente' order by data_hora", (V['QLB2B34'],)) or []] if False else [x[0] for x in q("select id from comb_abastecimentos where veiculo_id=%s and status='pendente' order by data_hora", (V['QLB2B34'],), um=False)]
r = conf("select comb_conferir(%s,'aprovado',61,500,null)", (ids[0],)); ok('preço da foto acima da tabela → alerta', r['status'] == 'ok')
ok('alerta PRECO_ACIMA_TABELA gravado', 'PRECO_ACIMA_TABELA' in admin('select alertas from comb_abastecimentos where id=%s', (ids[0],)))
ok('km/l calculado entre aprovados', admin('select kml from comb_abastecimentos where id=%s', (ids[0],)) is not None)
r = conf("select comb_conferir(%s,'aprovado',60,410,null)", (ids[1],))
a = admin('select row_to_json(a) from comb_abastecimentos a where id=%s', (ids[1],))
ok('valor da foto ≠ digitado → alerta', 'VALOR_DIFERENTE_DO_DIGITADO' in a['alertas'], a['alertas'])

print('\n== 8. Multas: quem dirigia')
r = conf("select comb_quem_dirigia('qlb-2b34', now())"); ok('placa com traço/minúscula funciona, mostra Pedro', r['vinculo'] and 'Pedro' in r['vinculo']['motorista'], r)
r = conf("select comb_quem_dirigia('QLA1A23', now() - interval '3 hours')"); ok('3 h atrás o QLA era do João', r['vinculo'] and 'João' in r['vinculo']['motorista'], r)
r = conf("select comb_quem_dirigia('QLA1A23', now())"); ok('agora o QLA é do Marcos', r['vinculo'] and 'Marcos' in r['vinculo']['motorista'], r)
r = conf("select comb_quem_dirigia('ZZZ9Z99', now())"); ok('placa desconhecida dá erro claro', r['status'] == 'erro')
erro('não conferente não consulta multas', lambda: curioso("select comb_quem_dirigia('QLA1A23', now())"), 'permiss')

print('\n== 9. Segurança (RLS e permissões)')
ok('logado sem ser conferente não vê abastecimentos', curioso('select count(*) from comb_abastecimentos') == 0)
ok('logado sem ser conferente não vê motoristas', curioso('select count(*) from comb_motoristas') == 0)
erro('visitante sem login não lê tabelas', lambda: q('select count(*) from comb_motoristas', papel='anon'), 'permission denied')
erro('visitante não chama login do motorista direto', lambda: q("select comb_login('9876',null,null,null)", papel='anon'), 'permission denied')
erro('logado não chama funções do motorista', lambda: curioso("select comb_sessao('x')"), 'permission denied')
ok('conferente vê abastecimentos', conf('select count(*) from comb_v_abastecimentos') > 0)
erro('conferente não altera abastecimento direto', lambda: conf("update comb_abastecimentos set status='aprovado'"), 'permission denied')
erro('conferente não apaga motorista', lambda: conf('delete from comb_motoristas'), 'permission denied')
erro('conferente não lê tokens dos celulares', lambda: conf('select count(*) from comb_dispositivos'), 'permission denied')
ok('conferente cadastra veículo', conf("insert into comb_veiculos (placa, modelo, combustivel, tanque_litros) values ('BRU0202','teste','diesel_s10',100) returning id") is not None)
erro('placa em formato errado é recusada', lambda: conf("insert into comb_veiculos (placa, modelo, combustivel, tanque_litros) values ('BRU-0202','t','diesel_s10',100)"), 'check')
erro('veículo com raio_m (bug antigo da tela) é recusado', lambda: conf("insert into comb_veiculos (placa, modelo, combustivel, tanque_litros, raio_m) values ('BRU0203','t','diesel_s10',100,300)"), 'raio_m')

falhas = [r for r in RES if not r[1]]
print(f'\n{len(RES) - len(falhas)} de {len(RES)} testes OK, {len(falhas)} falha(s)')
for f in falhas: print('  FALHA:', f[0], '|', f[2])
