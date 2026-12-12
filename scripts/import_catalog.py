"""Generate static catalog snapshots from the source files in DATA-SOURCES.md."""
import csv
import json
import re
import sys
from collections import defaultdict
from html import unescape
from pathlib import Path

source = Path(sys.argv[1])
