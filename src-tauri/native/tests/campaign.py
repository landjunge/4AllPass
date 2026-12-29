import json
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED) as archive:
    archive.writestr("projekt.json",json.dumps({
        "app":"4allpass","seite":"links","kampagne":"fixture","version":"1",
        "dauer_ms":9000,"format":1,"medien":{},
        "ebenen":[{"typ":"text","text":"Demo"},None,None]
    }))
