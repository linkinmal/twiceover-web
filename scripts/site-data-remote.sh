# Where the site's data comes from (ADR 1211 Decision 1). Read by fetch-site-data.sh and assert-head-of-site-data.sh.
#
# Empty: from the files committed here, under src/data/report-moves/ and src/data/analysis/.
# An address: from the head of that repository's main. There is no falling back from one to the other. If the
# repository cannot be read the build stops, and the live site stays as it was.
SITE_DATA_REMOTE=""
