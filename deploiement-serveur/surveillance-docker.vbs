' Lance surveillance-docker.ps1 sans ouvrir de fenetre (evite un flash a l'ecran toutes les 5 minutes).
Set fso = CreateObject("Scripting.FileSystemObject")
dossier = fso.GetParentFolderName(WScript.ScriptFullName)
commande = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & dossier & "\surveillance-docker.ps1"""
CreateObject("WScript.Shell").Run commande, 0, False
