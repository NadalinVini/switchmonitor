# Servidor de erros no Mac

Recebe os relatórios de erro do app, para quem o desenvolve ver o que falhou. É o [Bugsink](https://www.bugsink.com) rodando no Mac, sem custo, como LaunchAgent `br.switchmonitor.erros` (porta 7483). Ele fala o mesmo formato do Sentry: para trocar de serviço um dia, basta trocar o endereço (DSN) em `app/.env.local`.

**Só funciona na rede de casa.** Longe dela, os erros continuam guardados no celular (os 20 últimos). Para receber de outras pessoas, ver [antes-de-publicar.md](../../docs/antes-de-publicar.md).

## Instalar

Precisa do Python 3.11 ou mais novo ([python.org](https://www.python.org/downloads/)). Na raiz do repositório, no Terminal do Mac:

```bash
bash agent/mac-erros/instalar.sh
bash agent/mac-expo/instalar.sh
```

1. O primeiro baixa o Bugsink (cerca de 17 MB), pede um usuário e uma senha para o painel e grava o DSN em `app/.env.local`. As perguntas vêm em inglês, e o e-mail pode ficar em branco.
2. O segundo reinicia o app, para ele usar o DSN.
3. Se o macOS perguntar se o Python pode aceitar conexões de rede, permita.
4. No iPhone, ligue **Ajustes → Privacidade → Enviar relatórios de erro**. Sem isso, nada sai do celular.

O painel abre no próprio Mac, em `http://localhost:7483`. Use-o ali: pela rede, a senha passaria sem criptografia.

## O que fica guardado

- Tudo em `~/.switchmonitor-erros`: o programa, o banco e a chave. Só o seu usuário lê.
- Os 1.000 erros mais recentes. O IP de quem envia não é guardado, e o aviso de uso que o Bugsink mandaria aos autores está desligado.

## Atualizar e remover

- Rodar o `instalar.sh` de novo atualiza ou reinicia, sem perder erros nem a senha. A versão do Bugsink é fixa, no topo dele.
- `bash agent/mac-erros/desinstalar.sh` remove o serviço e diz como apagar os dados.
- Esqueceu a senha: `cd ~/.switchmonitor-erros && venv/bin/bugsink-manage changepassword <usuário>`.

## Problemas

- Log: `~/.switchmonitor/erros.log`. Estado: `launchctl print gui/$(id -u)/br.switchmonitor.erros`.
- Testar pela rede: `http://<nome-do-mac>.local:7483/health/ready` no Safari do iPhone deve mostrar `OK`.

## Licença

O Bugsink usa a PolyForm Shield: uso livre, exceto para criar um concorrente dele. O repositório não inclui o código dele; o instalador o baixa.
