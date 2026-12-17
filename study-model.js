export const limits=Object.freeze({loadingDelayMs:100,contextGapPx:8,contextInsetPx:6,nodeNoticeSuccessMs:1100,nodeNoticeFailureMs:2200,min:.15,max:5,step:.01,tap:6,width:132,height:46,gapX:158,gapY:100,margin:32,wheelDelay:180,wheelFactor:.002,samples:600,folder:"cluster-study",file:"study-map.json",attachments:"study-attachments",attachmentWidth:208,attachmentHeight:72,version:3,previousVersion:2,legacyVersion:1,attachmentCleanupFile:"study-attachment-cleanup.json",attachmentActivationMs:200,attachmentInputHeightPx:44,attachmentInputRadiusPx:12,attachmentRemoveSizePx:44,attachmentSelectionSizePx:28,attachmentSelectionRadiusPx:6,attachmentActionGapPx:6,attachmentMenuRowPx:44,attachmentMenuWidthPx:340,attachmentMenuIconPx:18,attachmentMenuTitleLines:2,attachmentPageSize:20,attachmentTitleMax:120,attachmentFileMax:1000,attachmentFilenameMax:255,attachmentListHeightVh:45,attachmentDialogWidthPx:420,attachmentStackWidthPx:32,attachmentStackHeightPx:38,downloadRevokeMs:1000,attachmentEvents:Object.freeze({directory:"learning.attachment.directory",append:"learning.attachment.append",remove:"learning.attachment.remove",batchDownload:"learning.attachment.batch.download",batchSelect:"learning.attachment.batch.select",guard:"learning.attachment.guard",menu:"learning.attachment.file.menu",rename:"learning.attachment.file.rename",details:"learning.attachment.file.details",edit:"learning.attachment.file.edit",read:"learning.attachment.read",cleanup:"learning.attachment.cleanup"})});
export const words={
 studyBatchDeleteRoot:["根節點不可刪除","Root node cannot be deleted","Impossible de supprimer la racine","ルートは削除できません","No se puede borrar la raíz","रूट हटाया नहीं जा सकता"],
 studyBatchCancelling:["正在完成目前操作，隨後停止…","Finishing current item, then stopping…","Arrêt après l’élément actuel…","現在の処理後に停止…","Deteniendo tras el elemento actual…","वर्तमान कार्य के बाद रुकेगा…"],
 studyBatchCancelled:["已取消，保留尚未刪除的節點","Cancelled; remaining nodes preserved","Annulé ; nœuds restants conservés","中止：残りのノードを保持","Cancelado; nodos restantes conservados","रद्द; शेष नोड सुरक्षित"],
 studyBatchComplete:["批量刪除完成","Batch deletion complete","Suppression terminée","一括削除完了","Eliminación completada","समूह हटाना पूर्ण"],
 studyBatchFailed:["刪除中斷，請檢查剩餘節點","Deletion stopped; check remaining nodes","Suppression interrompue","削除が中断されました","Eliminación interrumpida","हटाना बाधित हुआ"],

 studySingleSelect:["單選","Single select","Sélection simple","単一選択","Selección única","एकल चयन"],
 studyMultiSelect:["多選","Multi select","Sélection multiple","複数選択","Selección múltiple","बहु चयन"],
 studySelectAll:["全選","Select all","Tout sélectionner","すべて選択","Seleccionar todo","सभी चुनें"],
 studySelectDescendants:["連鎖","Select descendants","Sélectionner les descendants","子孫を選択","Seleccionar descendientes","संतति चुनें"],
 studyMultiActions:["操作","Actions","Actions","操作","Acciones","क्रियाएँ"],
 studyBatchMove:["同步移動","Move together","Déplacer ensemble","一括移動","Mover juntos","साथ ले जाएँ"],
 studyBatchDelete:["批量刪除","Batch delete","Suppression groupée","一括削除","Eliminar en lote","समूह हटाएँ"],
 studyClearSelection:["清除選取","Clear selection","Effacer la sélection","選択解除","Borrar selección","चयन हटाएँ"],

 studyMapUpdateRequired:["目前載入舊版 Map 模組，請重新整理頁面後再試。","An older Map module is loaded. Refresh the page and try again.","Un ancien module Map est chargé. Actualisez la page.","古い Map モジュールです。ページを再読み込みしてください。","Se cargó un módulo Map antiguo. Actualiza la página.","पुराना Map मॉड्यूल लोड है। पृष्ठ रीफ़्रेश करें।"],
 studyMapDownloadZip:["下載 ZIP","Download ZIP","Télécharger ZIP","ZIP をダウンロード","Descargar ZIP","ZIP डाउनलोड करें"],
 studyCanvasSettings:["畫布設定","Canvas settings","Réglages du canevas","キャンバス設定","Ajustes del lienzo","कैनवास सेटिंग"],
 studyNodeActions:["節點操作","Node actions","Actions du nœud","ノード操作","Acciones de nodo","नोड क्रियाएँ"],
 studyMapFiles:["檔案","Files","Fichiers","ファイル","Archivos","फ़ाइलें"],
 studyToolbarBack:["返回","Back","Retour","戻る","Volver","वापस"],
 studyPickNode:["請選擇節點","Select a node","Sélectionnez un nœud","ノードを選択","Selecciona un nodo","नोड चुनें"],
 studyRootType:["根節點","Root node","Nœud racine","ルートノード","Nodo raíz","मूल नोड"],
 studyChatType:["聊天室節點","Chat node","Nœud de discussion","チャットノード","Nodo de chat","चैट नोड"],
 studyAttachmentType:["附件節點","Attachment node","Nœud de fichiers","添付ノード","Nodo adjunto","अटैचमेंट नोड"],
 studyCreateGroup:["建立","Create","Créer","作成","Crear","बनाएँ"],
 studyManageGroup:["管理","Manage","Gérer","管理","Gestionar","प्रबंधित करें"],
 studyStructureGroup:["結構","Structure","Structure","構造","Estructura","संरचना"],
 studyFileGroup:["文件","Files","Fichiers","ファイル","Archivos","फ़ाइलें"],
 studyDragNode:["拖動選定節點","Drag selected node","Déplacez le nœud sélectionné","選択ノードをドラッグ","Arrastra el nodo seleccionado","चुना नोड खींचें"],
 studyFileActions:["文件操作","File actions","Actions du fichier","ファイル操作","Acciones de archivo","फ़ाइल क्रियाएँ"],
 studyPickFile:["請選擇文件","Select a file","Sélectionnez un fichier","ファイルを選択","Selecciona un archivo","फ़ाइल चुनें"],
 studyMapImport:["導入","Import","Importer","インポート","Importar","आयात"],
 studyMapExport:["導出","Export","Exporter","エクスポート","Exportar","निर्यात"],
 studyMapImportConfirm:["ZIP 的原始 Root 將成為目前 Root 的子節點；保留子樹、聊天室文件與連線，不覆寫既有節點。","The ZIP root becomes a child of the current root. Its subtree, chat files and links are restored without overwriting existing nodes.","La racine du ZIP devient un enfant de la racine actuelle. Sous-arbre, fichiers et liens sont restaurés sans écrasement.","ZIP のルートを現在のルートの子にし、既存ノードを上書きせずに子ツリー、ファイル、リンクを復元します。","La raíz del ZIP pasa a ser hija de la raíz actual. Se restauran subárbol, archivos y enlaces sin sobrescribir nodos.","ZIP का मूल वर्तमान मूल का चाइल्ड बनेगा। उपवृक्ष, फ़ाइलें और लिंक बिना ओवरराइट पुनर्स्थापित होंगे।"],
 studyMapArchiveNodes:["節點","Nodes","Nœuds","ノード","Nodos","नोड"],
 studyMapArchiveFinalizing:["正在完成 ZIP 作業","Finalizing ZIP operation","Finalisation du ZIP","ZIP 処理を完了中","Finalizando ZIP","ZIP प्रक्रिया पूरी हो रही है"],
 studyMapArchivePreparing:["正在驗證及處理 Map ZIP","Validating and processing Map ZIP","Validation et traitement du ZIP Map","Map ZIP を検証・処理中","Validando y procesando ZIP Map","Map ZIP की जाँच और प्रक्रिया"],
 studyMapExportReady:["Map ZIP 已交付瀏覽器下載","Map ZIP handed to browser for download","ZIP Map transmis au navigateur","Map ZIP をブラウザーに渡しました","ZIP Map enviado al navegador","Map ZIP ब्राउज़र को सौंपा गया"],
 studyMapImportReady:["已將 ZIP 還原為目前 Root 的子樹。","ZIP restored as a subtree of the current root.","ZIP restauré en sous-arbre de la racine actuelle.","ZIP を現在のルートの子ツリーとして復元しました。","ZIP restaurado como subárbol de la raíz actual.","ZIP वर्तमान मूल के उपवृक्ष के रूप में बहाल हुआ।"],
 studyMapArchiveFailed:["Map ZIP 處理失敗，原 Map 未被覆寫。","Map ZIP failed. The original Map was not overwritten.","Échec du ZIP Map. La Map originale est intacte.","Map ZIP の処理に失敗しました。元の Map は変更されていません。","Falló el ZIP Map. El Map original no se sobrescribió.","Map ZIP विफल। मूल Map नहीं बदला गया।"],
 studyMapArchiveLimit:["超過 Map ZIP 容量或檔案數上限。","Map ZIP exceeds size or file limits.","Le ZIP Map dépasse les limites.","Map ZIP が容量または件数の上限を超えています。","ZIP Map supera los límites.","Map ZIP आकार या फ़ाइल सीमा से अधिक है।"],
 studyMapArchiveCleanup:["匯入失敗，部分新增節點或檔案未能清理；請重新開啟 Map 檢查。","Import failed; some newly created nodes or files could not be removed. Reopen the Map to inspect.","Import échoué ; certains nouveaux nœuds ou fichiers subsistent. Rouvrez la Map.","インポート失敗。一部の新規ノードやファイルを削除できませんでした。Map を開き直してください。","Falló la importación; no se pudieron eliminar algunos nodos o archivos nuevos. Vuelve a abrir el Map.","आयात विफल; कुछ नए नोड या फ़ाइलें मिट नहीं सकीं। Map फिर खोलकर जाँचें।"],
 studyHome:["返回首頁","Back to home","Retour à l’accueil","ホームに戻る","Volver al inicio","होम पर लौटें"],
 studyBack:["返回心智圖","Back to map","Retour à la carte","マップに戻る","Volver al mapa","नक्शे पर लौटें"],
 studyToList:["返回學習倉庫","Back to study repositories","Retour aux dépôts d’étude","学習リポジトリに戻る","Volver a los repositorios de estudio","अध्ययन रिपॉज़िटरी पर लौटें"],
 study:["討論學習區","Study & Discussion","Étude et discussion","学習・ディスカッション","Estudio y debate","अध्ययन और चर्चा"],
 studyList:["學習倉庫","Study repositories","Dépôts d’étude","学習リポジトリ","Repositorios de estudio","अध्ययन रिपॉज़िटरी"],
 studyEdit:["操作模式","Edit mode","Mode édition","編集モード","Modo de edición","संपादन मोड"],
 studyFit:["適應畫布","Fit to view","Ajuster à la vue","全体を表示","Ajustar a la vista","पूरा नक्शा"],
 studyZoom:["縮放倍率","Zoom","Zoom","倍率","Zoom","ज़ूम"],
 studyArrange:["自動排列","Auto arrange","Disposition auto","自動整列","Ordenar","स्वतः सजाएँ"],
 studyUndo:["復原排列","Undo layout","Annuler la disposition","整列を元に戻す","Deshacer diseño","लेआउट पूर्ववत करें"],
 studyGrid:["背景格點","Grid","Grille","グリッド","Cuadrícula","ग्रिड"],
 studyStyle:["MAP 外觀","Map style","Style de carte","マップ表示","Estilo de mapa","नक्शे की शैली"],
 studyCurve:["曲線連接","Curved lines","Courbes","曲線","Curvas","घुमावदार रेखाएँ"],
 studyChild:["建立子節點","Add child","Ajouter un enfant","子ノードを作成","Añadir hijo","चाइल्ड जोड़ें"],
 studyPeer:["建立同級節點","Add sibling","Ajouter au même niveau","同階層に追加","Añadir al mismo nivel","समान स्तर पर जोड़ें"],
 studyRename:["重新命名","Rename","Renommer","名前を変更","Renombrar","नाम बदलें"],
 studyMove:["移動節點","Move node","Déplacer","移動","Mover","नोड खिसकाएँ"],
 studyCopy:["複製節點（空聊天室）","Copy with empty chat","Copier sans messages","空のチャットに複製","Copiar sin mensajes","खाली चैट के साथ कॉपी करें"],
 studyLink:["建立／移除關聯","Toggle link","Ajouter ou retirer un lien","関連付けを切替","Alternar enlace","लिंक जोड़ें या हटाएँ"],
 studyTarget:["點選另一個節點","Select another node","Sélectionnez un autre nœud","別のノードを選択","Selecciona otro nodo","दूसरा नोड चुनें"],
 studyDelete:["刪除節點","Delete node","Supprimer le nœud","ノードを削除","Eliminar nodo","नोड हटाएँ"],
 studyWarn:["刪除此聊天室與全部文件？子節點將移至上一層。","Delete this chat and files? Children move up one level.","Supprimer ce chat et ses fichiers ? Les enfants remontent d’un niveau.","チャットとファイルを削除しますか？子は一階層上に移ります。","¿Eliminar chat y archivos? Los hijos suben un nivel.","चैट और फ़ाइलें हटाएँ? चाइल्ड एक स्तर ऊपर जाएँगे।"],
 studyNodes:["節點","Nodes","Nœuds","ノード","Nodos","नोड"],
 studyPair:["快速配對","Quick pairing","Association rapide","クイックペアリング","Vinculación rápida","त्वरित पेयरिंग"],
 studyPrevious:["原配對","Previous pairing","Association précédente","現在のペア","Vinculación anterior","पिछला मिलान"],
 studyNone:["尚未配對","Unpaired","Non associé","未設定","Sin vincular","अनपेयर"],
 studyRetry:["重試","Retry","Réessayer","再試行","Reintentar","पुनः प्रयास"],
 studyOffline:["請先連接 Local Agent","Connect Local Agent first","Connectez Local Agent","Local Agent に接続してください","Conecta Local Agent","पहले Local Agent जोड़ें"],
 studyAttachment:["建立附件節點","Add attachment node","Ajouter une pièce jointe","添付ノードを作成","Añadir nodo adjunto","अटैचमेंट नोड जोड़ें"],
 studyAttachmentName:["節點名稱","Node name","Nom du nœud","ノード名","Nombre del nodo","नोड का नाम"],
 studyAttachmentHint:["名稱獨立於文件名稱","Name is independent of file names","Nom indépendant des fichiers","ファイル名とは別の名前","Nombre independiente de los archivos","फ़ाइल नामों से अलग नाम"],
 studyAddFiles:["新增文件","Add files","Ajouter des fichiers","ファイルを追加","Añadir archivos","फ़ाइलें जोड़ें"],
 studyFiles:["文件","Files","Fichiers","ファイル","Archivos","फ़ाइलें"],
 studyLoadMore:["載入更多","Load more","Charger plus","さらに読み込む","Cargar más","और लोड करें"],
 studyDirectoryAdd:["新增","Add","Ajouter","追加","Añadir","जोड़ें"],
 studyDirectoryRemove:["移除","Remove","Retirer","削除","Quitar","हटाएँ"],
 studySelectAll:["選擇全部","Select all","Tout sélectionner","すべて選択","Seleccionar todo","सभी चुनें"],
 studyClearAll:["取消全選","Clear selection","Tout désélectionner","選択解除","Deseleccionar todo","चयन हटाएँ"],
 studyDownloadConfirm:["確認下載","Confirm download","Confirmer le téléchargement","ダウンロード確定","Confirmar descarga","डाउनलोड की पुष्टि"],
 studyDownloadHint:["選取要下載的文件，再按確認下載。","Select files, then confirm download.","Sélectionnez les fichiers puis confirmez.","ファイルを選択してダウンロードを確定。","Selecciona archivos y confirma la descarga.","फ़ाइलें चुनें, फिर डाउनलोड की पुष्टि करें।"],
 studyDownloadPreparing:["準備下載","Preparing download","Préparation du téléchargement","ダウンロード準備中","Preparando descarga","डाउनलोड तैयार हो रहा है"],
 studyDownloadReady:["已交付瀏覽器下載","Download handed to browser","Téléchargement transmis au navigateur","ブラウザーにダウンロードを渡しました","Descarga enviada al navegador","डाउनलोड ब्राउज़र को सौंपा गया"],
 studyDownloadLimit:["超過 ZIP 容量上限，請分批下載。","ZIP size limit exceeded. Download in smaller batches.","Limite ZIP dépassée. Téléchargez par lots.","ZIP の上限を超えました。分割してダウンロードしてください。","Límite ZIP superado. Descarga en lotes menores.","ZIP सीमा पार हुई। छोटे समूहों में डाउनलोड करें।"],
 studyRemoveFile:["移除文件","Remove file","Retirer le fichier","ファイルを外す","Quitar archivo","फ़ाइल हटाएँ"],
 studyFileDetails:["詳細內容","Details","Détails","詳細","Detalles","विवरण"],
 studyFileName:["文件名稱","File name","Nom du fichier","ファイル名","Nombre del archivo","फ़ाइल नाम"],
 studyFileType:["文件類型","File type","Type de fichier","ファイル形式","Tipo de archivo","फ़ाइल प्रकार"],
 studyFileSize:["文件大小","File size","Taille du fichier","ファイルサイズ","Tamaño del archivo","फ़ाइल आकार"],
 studyFileModified:["最後修改時間","Last modified","Dernière modification","最終更新日時","Última modificación","अंतिम संशोधन"],
 studyFileIdentifier:["文件 ID","File ID","Identifiant du fichier","ファイル ID","ID del archivo","फ़ाइल ID"],
 studyFileExtensionHint:["保留原副檔名，僅修改文件名稱。","Keep the original extension.","Conservez l’extension originale.","元の拡張子を維持します。","Conserva la extensión original.","मूल एक्सटेंशन रखें।"],
 studyRemoveFilesConfirm:["確認移除","Confirm removal","Confirmer le retrait","削除を確定","Confirmar eliminación","हटाने की पुष्टि"],
 studyRemoveFilesHint:["選取要移除的文件，再按確認移除。","Select files, then confirm removal.","Sélectionnez les fichiers puis confirmez.","ファイルを選択して削除を確定します。","Selecciona los archivos y confirma la eliminación.","फ़ाइलें चुनें, फिर हटाने की पुष्टि करें।"],
 studyKeepFile:["附件節點至少保留一個文件","Keep at least one file in the attachment node","Conservez au moins un fichier","添付ノードには最低1ファイル必要です","Conserva al menos un archivo","कम से कम एक फ़ाइल रखें"],
 studyCleanupPending:["文件已移出節點，實體清理將於下次開啟時重試。","Files removed from the node; physical cleanup will retry on reopen.","Fichiers retirés du nœud ; nettoyage au prochain accès.","ノードから削除済み。実ファイルの削除は次回に再試行します。","Archivos retirados; se reintentará la limpieza al abrir.","फ़ाइलें नोड से हट गईं; सफ़ाई दोबारा खोलने पर होगी।"],
 studyPreviousImage:["上一張","Previous image","Image précédente","前の画像","Imagen anterior","पिछली छवि"],
 studyNextImage:["下一張","Next image","Image suivante","次の画像","Imagen siguiente","अगली छवि"],
 studyAttachmentLimit:["文件數量超過上限","File limit exceeded","Limite de fichiers dépassée","ファイル数の上限を超えました","Límite de archivos superado","फ़ाइल सीमा पार हुई"],
 studyChooseFile:["選擇文件","Choose file","Choisir un fichier","ファイルを選択","Elegir archivo","फ़ाइल चुनें"],
 studyNoFile:["尚未選擇文件","No file selected","Aucun fichier sélectionné","ファイルが選択されていません","Ningún archivo seleccionado","कोई फ़ाइल नहीं चुनी गई"],
 studyChangeFile:["更換文件","Change file","Changer de fichier","ファイルを変更","Cambiar archivo","फ़ाइल बदलें"],
 studySingleFile:["每個附件節點僅包含一個文件","One file per attachment node","Un fichier par nœud","添付ノードごとに1ファイル","Un archivo por nodo","प्रति नोड एक फ़ाइल"],
 studyAttachmentWarn:["刪除此附件節點及全部文件？子節點將移至上一層。","Delete this attachment node and all files? Children move up one level.","Supprimer ce nœud et ses fichiers ? Les enfants remontent d’un niveau.","添付ノードと全ファイルを削除しますか？子は一階層上に移ります。","¿Eliminar nodo y archivos? Los hijos suben un nivel.","नोड और सभी फ़ाइलें हटाएँ? चाइल्ड एक स्तर ऊपर जाएँगे।"],
 studyUnsupported:["此文件類型不支援檢視，請下載","Preview unavailable; download the file","Aperçu indisponible ; téléchargez le fichier","プレビュー不可。ダウンロードしてください","Vista previa no disponible; descarga el archivo","पूर्वावलोकन उपलब्ध नहीं; डाउनलोड करें"],
 studyCreating:["建立聊天室中","Creating chat","Création du chat","チャットを作成中","Creando chat","चैट बन रही है"],
 studyNodeCreating:["建立節點中","Creating node","Création du nœud","ノードを作成中","Creando nodo","नोड बनाया जा रहा है"],
 studyNodeDeleting:["刪除節點中","Deleting node","Suppression du nœud","ノードを削除中","Eliminando nodo","नोड हटाया जा रहा है"],
 studyNodeCreated:["建立完成","Node created","Nœud créé","ノードを作成しました","Nodo creado","नोड बन गया"],
 studyNodeDeleted:["刪除完成","Node deleted","Nœud supprimé","ノードを削除しました","Nodo eliminado","नोड हट गया"],
 studyNodeCreateFailed:["建立失敗","Creation failed","Échec de la création","作成に失敗しました","Error al crear","निर्माण विफल"],
 studyNodeDeleteFailed:["刪除失敗","Deletion failed","Échec de la suppression","削除に失敗しました","Error al eliminar","हटाना विफल"],
 studyNodePrepare:["準備節點","Prepare node","Préparer le nœud","ノードを準備","Preparar nodo","नोड तैयार करें"],
 studyNodePersist:["儲存節點資料","Save node data","Enregistrer le nœud","ノードデータを保存","Guardar nodo","नोड डेटा सहेजें"],
 studyNodeRemoveLinks:["移除節點與關聯","Remove node and links","Supprimer le nœud et les liens","ノードとリンクを削除","Eliminar nodo y enlaces","नोड और लिंक हटाएँ"],
 studyStageVerifyRepo:["驗證倉庫","Verify repository","Vérifier le dépôt","リポジトリを確認","Verificar repositorio","रिपॉज़िटरी सत्यापित करें"],
 studyStageMapData:["載入節點與關聯","Load nodes and links","Charger les nœuds et liens","ノードとリンクを読み込む","Cargar nodos y enlaces","नोड और लिंक लोड करें"],
 studyMapOpening:["載入心智圖","Loading map","Chargement de la carte","マップを読み込み中","Cargando mapa","नक्शा लोड हो रहा है"],
 studyOpening:["初始化聊天室中","Initializing chat","Initialisation du chat","チャットを初期化中","Inicializando chat","चैट शुरू हो रही है"],
 studyStageCreate:["建立聊天室","Create chat","Créer le chat","チャットを作成","Crear chat","चैट बनाएँ"],
 studyStageRepo:["初始化倉庫","Initialize repository","Initialiser le dépôt","リポジトリ初期化","Inicializar repositorio","रिपॉज़िटरी शुरू करें"],
 studyStageFiles:["載入訊息與文件","Load messages and files","Charger messages et fichiers","メッセージとファイルを読み込む","Cargar mensajes y archivos","संदेश और फ़ाइलें लोड करें"],
 studyStageView:["同步介面","Prepare interface","Préparer l’interface","画面を準備","Preparar interfaz","इंटरफ़ेस तैयार करें"],
 studyStageVerify:["驗證聊天室","Verify chat","Vérifier le chat","チャットを確認","Verificar chat","चैट सत्यापित करें"],
 studyStageSave:["儲存附件","Save attachment","Enregistrer le fichier","添付を保存","Guardar adjunto","अटैचमेंट सहेजें"],
 studyConflict:["資料已變更，請重新開啟","Data changed. Reopen to refresh.","Données modifiées. Rouvrez la carte.","データが変更されました。再度開いてください。","Datos modificados. Vuelve a abrir.","डेटा बदला है। फिर खोलें।"]
};
// Node-relative placement uses client coordinates, not the global viewport.
export function contextMenuPosition(anchor,bounds,size){
 const gap=limits.contextGapPx,inset=limits.contextInsetPx;
 const clamp=(n,min,max)=>Math.max(min,Math.min(Math.max(min,max),n));
 const right=anchor.right+gap,left=anchor.left-gap-size.width,below=anchor.bottom+gap,above=anchor.top-gap-size.height;
 const x=clamp(anchor.left,bounds.left+inset,bounds.right-inset-size.width);
 const y=clamp(anchor.top,bounds.top+inset,bounds.bottom-inset-size.height);
 if(right+size.width<=bounds.right-inset)return {x:right,y};
 if(left>=bounds.left+inset)return {x:left,y};
 if(below+size.height<=bounds.bottom-inset)return {x,y:below};
 if(above>=bounds.top+inset)return {x,y:above};
 return {x,y};
}
export function zoomAt(v,[x,y],[nx,ny],factor){
 const s=Math.min(limits.max,Math.max(limits.min,v.s*factor));
 v.x=nx-(x-v.x)*s/v.s;
 v.y=ny-(y-v.y)*s/v.s;
 v.s=s;
}
export function nodePosition(nodes,parent,attachment=false){
 const p=nodes.find(n=>n.id===parent);
 if(!p)throw Error("repoInvalid");
 let x=p.x,y=p.y+limits.gapY;
 if(attachment){
  while(nodes.some(n=>Math.abs(n.y-y)<limits.attachmentHeight&&Math.abs(n.x-x)<limits.attachmentWidth))x+=limits.attachmentWidth+limits.gapX-limits.width;
 }else{
  while(nodes.some(n=>Math.abs(n.y-y)<(limits.height+(isAttachment(n)?limits.attachmentHeight:limits.height))/2&&Math.abs(n.x-x)<(limits.width+(isAttachment(n)?limits.attachmentWidth:limits.width))/2))x+=limits.gapX;
 }
 return {x,y};
}
const attachmentId=id=>typeof id==="string"&&/^att_[0-9a-f-]{36}$/.test(id);
export const attachmentBlobId=f=>f.blobId??f.id;
const fileMeta=f=>!!f&&attachmentId(f.id)&&(!Object.hasOwn(f,"blobId")||attachmentId(f.blobId))&&typeof f.name==="string"&&f.name.length>0&&Number.isSafeInteger(f.size)&&f.size>=0&&typeof f.mime==="string";
export const isAttachment=n=>n?.kind==="attachment"&&fileMeta(n)&&(!Object.hasOwn(n,"files")||(Array.isArray(n.files)&&n.files.length>0&&n.files.length<=limits.attachmentFileMax&&n.files.every(fileMeta)&&new Set(n.files.map(f=>f.id)).size===n.files.length&&new Set(n.files.map(attachmentBlobId)).size===n.files.length&&n.files.reduce((sum,f)=>sum+f.size,0)===n.size));
export function attachmentFiles(n){if(!isAttachment(n))throw Error("repoInvalid");return n.files||[{id:n.id,name:n.name,size:n.size,mime:n.mime}]}
export function attachmentRows(data){return (data.nodes||[]).filter(isAttachment).map(n=>({id:n.id,name:n.name,size:n.size,mime:n.mime,kind:"attachment",...(n.files?{files:n.files.map(f=>({...f}))}:{})}))}
// The preview and persisted deletion must reconnect the same children.
export function withoutNode(graph,id){
 const target=graph.nodes.find(n=>n.id===id);
 if(!target?.parent)throw Error("repoInvalid");
 return {...graph,nodes:graph.nodes.filter(n=>n.id!==id).map(n=>n.parent===id?{...n,parent:target.parent}:n),
  links:graph.links.filter(pair=>!pair.includes(id))};
}
export function reconcile(rows,data){
 const old=new Map(data.nodes?.map(n=>[n.id,n])),root=rows[0].id;
 const nodes=rows.map(({id,...row},i)=>{
  const n=old.get(id);
  return {id,parent:i?n?.parent||root:null,x:Number.isFinite(n?.x)?n.x:i*limits.gapX,y:Number.isFinite(n?.y)?n.y:i?limits.gapY:0,...(isAttachment({id,...row})?{kind:"attachment",name:row.name,size:row.size,mime:row.mime,...(row.files?{files:row.files.map(f=>({...f}))}:{})}:{})};
 });
 const index=new Map(nodes.map(n=>[n.id,n])),valid=new Set([root]);
 for(const node of nodes){
  let n=node;
  const path=new Set();
  while(!valid.has(n.id)){
   path.add(n.id);
   if(!index.has(n.parent)||path.has(n.parent)){n.parent=root;break}
   n=index.get(n.parent);
  }
  for(const id of path)valid.add(id);
 }
 const links=(data.links||[]).filter(([a,b])=>a!==b&&valid.has(a)&&valid.has(b));
 return {version:limits.version,revision:data.revision||0,nodes,links};
}
// Iterative traversal keeps deep trees off the JS call stack.
export function arrange(nodes){
 const children=new Map(nodes.map(n=>[n.id,[]]));
 for(const n of nodes)if(n.parent)children.get(n.parent).push(n);
 const order=[nodes[0]];order[0].y=0;
 for(const n of order)for(const child of children.get(n.id)){child.y=n.y+limits.gapY;order.push(child)}
 let x=0;const gap=nodes.some(isAttachment)?Math.max(limits.gapX,limits.attachmentWidth+limits.gapX-limits.width):limits.gapX;
 for(const n of order.reverse()){
  const group=children.get(n.id);
  if(group.length)n.x=(group[0].x+group.at(-1).x)/2;
  else {n.x=x;x+=gap}
 }
}
