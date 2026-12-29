# KERNEL LAUNCH | Downloads

Distribuição pública de APKs. Nenhuma conta é exigida dos clientes no Launcher.

## Publicar uma atualização
1. Entre na conta proprietária e abra **Releases > Draft a new release**.
2. Escolha uma tag inédita começando com **app-v**, por exemplo `app-v1`.
3. O título é o nome exibido do aplicativo. Escreva as novidades na descrição.
4. Envie o seu APK completo, próprio ou autorizado, assinado, renomeado para **application.apk** (até 500 MB). Publique a Release.
5. Na aba Actions, acompanhe **Atualizar aplicativo no KERNEL LAUNCH**. O sistema verifica a assinatura, lê o identificador e versão, calcula SHA-256 e atualiza o feed automaticamente. O mesmo pacote e assinatura devem permanecer nas atualizações, com código de versão igual ou crescente. O Launcher 1.1.0 compara o SHA-256 do APK instalado, identificando alterações mesmo quando o código de versão não muda.
6. A atualização aparece no Launcher quando o cliente verifica ou quando o Android executa a verificação periódica.

O APK do próprio Launcher é separado: a tag começa com `launcher-v` e o arquivo é `KERNEL-LAUNCH.apk`. Essa publicação não altera a versão distribuída dentro do Launcher.

O Android mantém a confirmação normal de instalação. Não publique segredos, chaves, arquivos de terceiros sem autorização ou dados pessoais neste repositório público.
