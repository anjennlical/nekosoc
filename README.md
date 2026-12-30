<div align="center">
  <img src="frontend/public/favicon.svg" alt="Neko, a gatinha do NekoSOC" width="88">
  <h1>NekoSOC</h1>
  <p><strong>Caderno de investigação para analistas SOC L1 e estudantes</strong></p>
  <p>
    <img alt="Versão 0.5 MVP" src="https://img.shields.io/badge/v0.5-MVP-fccbe0?style=flat-square&amp;labelColor=6d1743">
    <img alt="Uso local com SQLite" src="https://img.shields.io/badge/local-SQLite-eee6fd?style=flat-square&amp;labelColor=6d1743">
    <img alt="Relatórios em português e inglês" src="https://img.shields.io/badge/relat%C3%B3rios-PT%20%2F%20EN-dcf3ea?style=flat-square&amp;labelColor=6d1743">
  </p>
  <p><a href="#abrir">Instalação</a> · <a href="#primeira-vez">Primeira investigação</a> · <a href="#seus-dados">Dados e backups</a></p>
</div>

O NekoSOC reúne o diário do turno, as evidências e o relatório de cada caso. Enquanto você investiga, pode voltar de uma conclusão ao registro que a sustenta e anotar o que ainda precisa conferir. Tudo fica no seu computador.

### 🐾 Caso de demonstração · LAB-8816

> O firewall bloqueou uma conexão de `10.20.2.17` para `203.0.113.11` na porta `80`. Houve outras tentativas? Alguma passou?

Abra o caso **LAB-8816** para explorar essa pergunta com dados fictícios. Confira a ação registrada pelo firewall, procure o destino nas evidências e compare os horários na linha do tempo. No relatório, separe o que o log confirma do que ainda depende de outra consulta.

## Abrir

Instale [Python 3.11 ou superior](https://www.python.org/downloads/) e [Node.js 22 ou superior com npm](https://nodejs.org/). Baixe e extraia o ZIP do repositório ou clone o projeto. Na primeira execução, o iniciador usa a internet para instalar as dependências e compilar a interface.

| Sistema | Como iniciar na pasta do projeto |
| --- | --- |
| Windows | Clique duas vezes em `start.bat` |
| Linux e macOS | Execute `sh start.sh` |

O navegador abre em <http://127.0.0.1:8471>. Mantenha o terminal aberto durante o uso. Para encerrar o servidor, pressione `Ctrl+C`.

<details>
<summary>Opções de inicialização</summary>

| Opção de `python start.py` | Efeito |
| --- | --- |
| `--data PASTA` | Guarda os dados em outra pasta (padrão: `data`) |
| `--dev` | Recarga automática em <http://127.0.0.1:5174>. Exige Node.js 22 ou mais novo |
| `--rebuild` | Recompila a interface. Exige Node.js |
| `--port N`, `--no-browser` | Outra porta, sem abrir o navegador |

</details>

## Primeira vez

A Neko pergunta como chamar você, como pretende usar o app e por onde quer começar. Dá para pular a
qualquer momento, e quem fecha no meio continua da mesma tela.

- **Primeira investigação:** tutorial de 7 etapas na interface de verdade, com um incidente inventado. O
  caso de treino fica separado: não entra na lista, no turno nem nos backups de um caso ou turno.
- **Tour:** 11 paradas pelas áreas do app. Setas avançam e voltam, `Esc` pausa.
- **Dicas de mentoria:** aparecem uma vez cada, quando fazem sentido, e podem ser desligadas.

Em **Configurações > Aprendizado e ajuda** você refaz tudo isso sem perder nenhuma investigação.

## O que dá para fazer

- **Turnos:** iniciar, pausar, encerrar, anotar atividades e deixar recado para o próximo. O diário
  guarda todos e pesquisa por data, caso, categoria, indicador ou palavra.
- **Evidence Inbox:** colar ou abrir logs, JSON, CSV, TSV, chave=valor, e-mails ou texto. Você confere
  a prévia antes de registrar. O original fica inteiro e o que não foi reconhecido aparece à parte.
- **Tabelas:** eventos de rede, e-mails, autenticação e threat intelligence, com filtro, ordenação,
  edição, colunas próprias, duplicadas, ligação com evidências e CSV.
- **Entidades e relações:** reconhecidas pelo formato, revisadas por você. Só a reputação que você
  registra torna algo um indicador de ameaça.
- **Linha do tempo:** separa o que foi observado do que você fez, mostra o horário original e converte
  só quando o fuso é conhecido.
- **Playbooks e motor:** três roteiros adaptativos, 21 modelos de SPL para copiar e sugestões com
  regras, evidências e lacunas à vista. A decisão é sempre sua.
- **Relatório:** modelos TryHackMe SOC Simulator (6 partes) e Professional SOC Report (13 seções), em
  português e inglês. Cada trecho mostra de onde veio. Sua edição nunca é trocada sem você confirmar.
- **Exportar:** Markdown, TXT, JSON, PDF, CSV das tabelas e uma cópia anonimizada.
- **Backup:** de um caso, um turno ou tudo, com conferência antes de restaurar.

`Ctrl+K` pesquisa em tudo.

## Seus dados

Ficam em `data/workspace.db` (SQLite). As cópias automáticas, feitas antes de migrar, restaurar ou
atualizar o banco, ficam em `data/backups`.

**Vindo de uma versão anterior.** Na primeira abertura, o app oferece baixar uma cópia dos casos deste
navegador e convertê-los. Os casos da v0.1 entram por **Configurações > Seus dados**. Em nenhum caso o
original é alterado.

**Dados reais.** O arquivo não é criptografado e qualquer pessoa com acesso à sua conta no computador
pode lê-lo. O NekoSOC não é um sistema autorizado para dados corporativos: siga a política da sua
organização e não guarde dados reais dela em um dispositivo pessoal sem autorização. A cópia
anonimizada troca IPs internos, contas, dispositivos e domínios, mas não reconhece nomes de pessoas nem
dados soltos no texto. Confira antes de compartilhar.

**Apagar.** Configurações tem **Apagar tudo**, com confirmação digitada. Não apaga o banco da v0.1 nem os
backups que você baixou.

O caso LAB-8816 é inventado e aparece marcado como **Demonstração**.

## Limites

- O app não consulta reputação nem o SIEM. Registra o que você informou e de onde veio.
- Uma evidência errada leva a uma sugestão errada.
- Datas ambíguas, como 03/04/2026, ficam para você revisar.
- O texto que você escreve não é traduzido no relatório em inglês.
- Uma pessoa por vez. Duas abas funcionam: em um conflito, as duas versões são mantidas.
- Importação de até 2 milhões de caracteres e 5.000 linhas por vez.

## Desenvolver

React e TypeScript na interface, FastAPI no servidor e SQLite para os dados locais.

```
python start.py --dev
cd frontend && npm test && npm run build
cd backend  && pip install -r requirements-dev.txt && python -m pytest
```

`npm test` inclui o fluxo completo com o backend de verdade. Ele é pulado se não houver `.venv`.
