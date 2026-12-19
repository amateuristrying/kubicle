FROM postgres:17-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends awscli ca-certificates && rm -rf /var/lib/apt/lists/* && install -d -m 700 -o postgres /state
COPY backup/*.sh /opt/
USER postgres
ENTRYPOINT ["bash","/opt/schedule.sh"]
